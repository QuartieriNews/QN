/**
 * session-boundary.js — workstream A: the boundary of the open sitting in the text of a recording
 * (recording-text.js): the formal acts heard, the open stretches, what stays out — its minutes and
 * length only — what a person must listen to first, and the text of the open sitting. The rules are
 * in tools/sources-study/report2/SPECIFICA_NOMI_E_TERRITORIO.md, section 2 (DEC-105), DEC-036
 * point 5 and docs/pilota/WORKSTREAM_A.md, section 5 («Il confine», with the builder's readings and
 * their limits); this file does not restate them. It calls no model (docs/pilota/CONTRATTI.md,
 * section 7 A, row Costi).
 * Acceptance: tests/test_session_boundary.js (T-A3-09…T-A3-12, T-A3-15) and, on the invented corpus,
 * tests/test_session_boundary_corpus.js (T-A3-10).
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so the
 * tail exports and stops; inside the n8n Code node ("Run Once for Each Item") the same file runs
 * its adapter.
 */
'use strict';
const crypto = require('crypto');

/** The states a part begins and ends in; after `segreta` only a declared act resumes. */
const STATES = Object.freeze(['mai_aperta', 'aperta', 'sospesa', 'segreta', 'chiusa']);
/** The builder's readings, in seconds (WORKSTREAM_A, section 5, «Il confine»). */
const SILENCE_S = 120;
const SILENCE_ASKED_S = 30;
const ASKED_FOR_S = 300;
const AGAIN_S = 60; // so soon after an exit nothing but a declared act resumes
const PROOF_S = Object.freeze([10, 900]); // how far the act that proves an undeclared one may be
const LATE_S = 180; // an act this long after a closure contradicts it
const LINE_S = 10;
/** An act is said in one breath: it never runs across the end of a sentence or a pause this long. */
const BREATH_S = 5;
/** The words of the net look for the sitting this many words away. */
const NEAR = 6;

/* ----- the words of the forms, on the folded text (no accents, no punctuation) ------- */

const NUM = '(?:\\d+|un|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici|tredici|quattordici|quindici|sedici|diciassette|diciotto|diciannove|vent\\w+|trent\\w+|quarant\\w+|mezz\\w*|qualche|pochi|poch\\w+)';
const TIME = '(?:quarto d ora|minut\\w+|second\\w+|attim\\w+|moment\\w+|or[ae]|oretta|mezz\\w*)';
const MONTH = '(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)';
const WEEKDAY = '(?:lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica)';
/** The sitting, as a transcription writes it, mistakes included. */
const BODY = '(?:[sc]e?dut+[ae]|saduta|sedura|sedua|lavori|con[sc]i(?:gl|l|g)io|as+emblea|sessione|com+is+ione|riunione|adunanza)';
const OTHER_BODY = /^(?:consiglio (?:di stato|dei ministri|regionale|europeo|d istituto|di istituto|di amministrazione)|commissione (?:elettorale|europea|parlamentare|regionale|tributaria|di gara|aggiudicatrice)|assemblea (?:condominiale|dei soci|sindacale|regionale))/;
const DET = '(?:(?:la|il|i|l|lo|questa|questo|questi|nostra|nostro|nostri|odierna|odierno|presente|a|al|ai|alla|con|di) ){0,3}';
const FILL = '(?:(?!stat[aoi]\\b|non\\b)\\w+ ){0,3}?';
const DECLARE = 'dichiar(?:o|iamo)';
const SUSPENDED = 's[ou]s?p(?:es|ens|ez|est|is)[aoi]';
const CLOSED = '(?:[ck]h?ius[aoi]|tolt[ao]|sciolt[aoi]|conclus[aoi]|terminat[aoi]|finit[aoi]|desert[ao]|levat[ao])';
const SURELY = '(?:(?:quindi|pertanto|dunque|formalmente|ufficialmente|ora|adesso|di nuovo|nuovamente|cosi|allora|valida e) ){0,2}';
/** An act said as an act: «dichiaro … la seduta», «la seduta è …», «è … la seduta». `lavori` alone,
 *  without «dichiaro», may be works on something: the net hears it. */
const said = (participle, fill) => [`${DECLARE} ${FILL}${participle} ${SURELY}${DET}${BODY}`, `${DECLARE} ${DET}${BODY} ${FILL}${participle}`,
  `(?:la|il|questa|questo) (?!lavori)${BODY} (?:e|viene|va|risulta|rimane|resta) ${fill}${participle}`, `(?:e|viene) ${fill}${participle} (?:la|il|questa|questo) (?!lavori)${BODY}`];
const verb = (forms) => [`(?:${forms}) ${SURELY}${DET}${BODY}`];

/** Who is given the floor. Not the clerk, nor anyone called for the roll. */
const ROLE = '(?:consiglier|president|assessor|capogruppo|vicepresident|minisindac)\\w*';
const CLERK = '(?:segretari|direttor|direttric|uffici|te(?: |$)|(?:\\w+ ){1,8}appello)';
const GUEST = '(?:ospit|audit|assessor|dottor|dott|ingegner|architett|comandant|rappresentant|delegat|professor|avvocat|responsabil)\\w*';

/** What may be said of the sitting without stopping it: anything else said of it is a doubtful exit. */
const NOT_HARM = '(?!(?:(?:e|non|si|ora|gia|ancora|sempre|quindi|formalmente|ufficialmente|regolarmente|di nuovo|nuovamente|stat[ao]) )*(?:e|valida|apert\\w|ripres\\w|riapert\\w|pubblic\\w|convocat\\w|iniziat\\w|registrat\\w|trasmess\\w|validamente|in|di|stata|svolt\\w|tenut\\w|apre|riprende|svolge|tiene|molto|important\\w|lung\\w|la|il|per|quella|quell)(?: |$))';

/** After this exit only a declared act resumes, so on the same words it hides every other suspension. */
const SECRET = 'seduta segreta o diretta fermata';
/** The forms: [act, how it is said, label, expressions]. How: `dichiarato`, `detto` (the verb of the
 *  sitting in the present), `dubbio`; for `lavori` — an act that only an open sitting has — `vale`,
 *  `primo`, `apre`, `punto`, `cortesia`: FIRST and SECOND say what each can do. */
const FORMS = [
  ['apertura', 'dichiarato', 'dichiarata', said('apert[aoi]', SURELY).concat([`${DECLARE} (?:l )?apertura (?:della|dei|del) ${DET}${BODY}`])],
  ['apertura', 'detto', 'inizio dei lavori', verb('apro|apriamo|iniziamo|cominciamo|si apre|(?:do|diamo) (?:quindi |ora |ufficialmente )?(?:inizio|avvio)|avviamo')],
  ['ripresa', 'dichiarato', 'dichiarata', said('(?:ripres[aoi]|riapert[aoi])', SURELY).concat([`${DECLARE} la (?:ripresa|riapertura) (?:della|dei|del) ${DET}${BODY}`,
    `(?:la|il) ${BODY} (?:torna|ritorna|riprende|e di nuovo|e nuovamente) (?:\\w+ ){0,2}pubblic[ao]`])],
  ['ripresa', 'detto', 'ripresa dei lavori', verb('riprendo|riprendiamo|ricominciamo|riapro|riapriamo|si riprende|(?:do|diamo) ripresa|riprende|riprendono').concat([`(?:la|il) ${BODY} riprende`, 'i lavori riprendono'])],
  ['accenno', 'dubbio', 'una ripresa accennata', ['^(?:(?:bene|allora|ok|eccoci|colleghi|dunque|prego) ){0,3}riprendiamo(?= pure$|$)', '(?:rieccoci|eccoci di nuovo|siamo tornati|bentornati)',
    `(?:${CLOSED}|terminat\\w|finit\\w) (?:la|questa) (?:pausa|sospensione|interruzione)`, `(?:pausa|sospensione|interruzione) e ${FILL}${CLOSED}`]],
  ['sospensione', 'dichiarato', 'dichiarata', said(SUSPENDED, FILL).concat([`${DECLARE} (?:la )?sospensione`])],
  ['sospensione', 'dichiarato', 'sospesa', [`(?:sospendo|sospendiamo) ${FILL}${DET}${BODY}`, '(?:concedo|concediamo|accordo|accordiamo|dispongo|disponiamo) (?:\\w+ ){0,5}sospensione', '(?:e|viene) (?:concessa|accordata|accolta) (?:la|una) sospensione', 'sospensione (?:e )?(?:concessa|accordata|accolta)', 'accol(?:go|ta|ta la|go la) (?:\\w+ ){0,2}sospensione', `(?:richiesta e )?(?:accolta|concess[aoi]) (?:\\w+ )?${NUM} ${TIME}`]],
  ['sospensione', 'dubbio', 'la seduta detta in altro modo', [`(?<!se |quando |qualora )(?:la|questa) (?:[sc]edut[ae]|riunione) (?:odierna )?(?:e|viene|sara|va|non|si|resta|rimane) ${NOT_HARM}\\w+`, '(?:sgomb\\w+|liber\\w+|evacu\\w+) (?:l )?aula', 'aula (?:va|e|deve essere) (?:sgomb|liber|evacu)\\w+']],
  ['sospensione', 'dubbio', SECRET, [`${BODY} (?:\\w+ ){0,6}(?<!(?:scrutinio|voto)(?: e| sara)? (?=segreto)|(?:votazione|elezione|sched[ae]|urna) (?=segreta)|non (?:e|sara)(?: piu)? )segret[ao]`, 'in seduta segreta', 'seduta riservata', '(?:a|le) porte chiuse', 'seduta non pubblica', `${BODY} non (?:e|sara|puo essere)(?: piu)? pubblic[ao]`, '(?:spe[gn]+\\w+|interromp\\w+|sospend\\w+|chiud\\w+|ferm\\w+|blocc\\w+|in pausa) (?:\\w+ )?(?:la|questa) (?:diretta|registrazione|trasmissione)', '(?:interromp\\w+|sospend\\w+|chiud\\w+|stacc\\w+|togli\\w+|tolgo) (?:il|lo|l|la) (?:collegamento|streaming|video|audio|diretta)', '(?:il|del) pubblico (?:\\w+ ){0,3}(?:uscire|esca|allontan\\w+)', 'parte pubblica (?:\\w+ )?(?:finisc|termin|conclu|chiu)\\w+']],
  ['sospensione', 'dubbio', 'numero legale mancante', ['(?:manca|mancanza del|mancato|non c e(?: piu)?|non abbiamo(?: piu)?|venuto meno|viene meno|venendo meno|cade|caduto|senza)(?: il)? numero legale', 'numero legale (?:\\w+ ){0,3}(?:manca\\w*|meno|cadut\\w+|non c e)', 'numero legale non c e', 'non (?:c e|siamo)(?: piu)?(?: il| in)? numero', 'manca il numero', 'numero (?:legale )?non (?:e|viene) (?:stato )?raggiunto', 'non (?:raggiungiamo|abbiamo raggiunto|raggiunge) il numero', 'sotto il numero', `siamo (?:in )?${NUM} non basta(?:no)?`, 'rifa\\w+ l appello', 'seduta non e valida', '(?:va|andiamo|passiamo|andra) in seconda convocazione', '(?:seduta|lavori|consiglio|commissione) (?:\\w+ )?non (?:puo|possono|possiamo) (?:proseguire|continuare|andare avanti)']],
  ['sospensione', 'dubbio', 'ripresa annunciata', [`(?:riprend\\w+|ricominci\\w+|rientr\\w+|torniamo|ci (?:ri)?ved\\w+|ci (?:ri)?trov\\w+|ci ritrov\\w+|ci sentiamo|tornate|torn[oa]|proseguiamo|continuiamo|(?:seduta|consiglio|commissione|discussione) (?:prosegue|continua)|lavori proseguiranno|ripartiamo|vi aspetto|riproviamo|ci (?:ri)?aggiorn\\w+)(?: \\w+){0,4} (?:(?:tra|fra) (?:\\w+ ){0,3}(?:${TIME}|poco|breve|un po)|nella prossima|(?:alle|all|verso le) (?:ore )?${NUM}|domani|dopo|piu tardi|appena|quando|in seconda convocazione|${WEEKDAY})`,
    'a (?:tra|fra) poco', 'torniamo subito', `(?:resto|seguito|rimandiamo) (?:\\w+ ){0,3}(?:domani|${WEEKDAY}|prossim\\w+)`, `^(?:grazie )?a ${WEEKDAY}$`, 'di nuovo (?:qui|in aula)$', `^(?:(?:allora|quindi|grazie) )?appuntamento (?:alle|a|fra|tra) \\w+`, '(?:attendiamo|aspettiamo) (?:\\w+ ){0,5}prima di (?:prosegu|continu|inizi|cominci|riprend|andare avanti)\\w*', `(?:aspettiamo|attendiamo|aspettate) (?:altri )?${NUM} ${TIME}`, `^${NUM} minut\\w+(?= il tempo| per| e poi|$)`, '^(?:\\w+ ){0,3}a (?:dopo|tra poco|fra poco|piu tardi|domani)$']],
  ['sospensione', 'dubbio', 'una pausa detta', [`(?:facciamo|facciamoci|prendiamo|prendiamoci|stacchiamo|diamoci|concediamoci)(?: \\w+){0,3} ${NUM} (?:minut\\w+|or[ae]|quarto)`, `(?:prendetevi|vi do|vi concedo) ${NUM} minut\\w+`, '(?:una|un|breve|minuti di) (?:sosta|intervallo|break|stop|stacco)', '^(?:break|intervallo)', 'stacchiamo', `${NUM} ${TIME} (?:ai|per i) (?:gruppi|capigruppo|consiglieri)`, `gruppi (?:hanno )?${NUM} ${TIME}`, `(?<!(?:le|gli|ti|la) )(?:concedo|concediamo|diamo|do) (?:\\w+ ){0,2}${NUM} ${TIME}(?= ai| ad| per i|$)`, '^(?:\\w+ )?stop(?! a)', 'stop alla (?:diretta|registrazione)', `usciamo (?:\\w+ )?(?:un|qualche) ${TIME}`, 'stacc\\w+ (?:i|il) microfon[oi]', '(?:ci|vi) (?:rivediamo|riaggiorniamo|ritroviamo)']],
  ['sospensione', 'dubbio', 'la fine detta', ['per oggi e tutto', 'e tutto per oggi', 'basta cosi(?= per oggi)', 'per oggi (?:\\w+ ){0,2}bast\\w+', 'fine (?:seduta|lavori|trasmissione|consiglio|commissione)', '(?:concluso|esaurito|terminato) l ordine del giorno', 'l ordine del giorno e (?:concluso|esaurito|terminato)', '(?:terminati|esauriti|conclusi|finiti) i punti', 'non ci sono i (?:numeri|consiglieri)', '^(?:e )?fine(?: grazie)?$', `(?:siamo|arrivati|giunti) (?:\\w+ )?(?:alla fine|al termine|in chiusura|alla conclusione) (?:della|dei|del|di) ${DET}${BODY}`, `(?<!(?:alla|verso la|entro la|della|dalla|per la) )fine (?:della|dei|del|di) ${DET}${BODY}`]],
  ['chiusura', 'dichiarato', 'dichiarata', said(CLOSED, FILL).concat([`${DECLARE} (?:la )?(?:chiusura|conclusione|fine) (?:della|dei|del) ${DET}${BODY}`])],
  ['chiusura', 'dichiarato', 'tolta', [`(?:tolgo|togliamo|sciolgo|sciogliamo) ${FILL}${DET}${BODY}`]],
  ['lavori', 'vale', 'parola data', [`(?:do|diamo|cedo|cediamo|passo|passiamo) (?:\\w+ )?(?:la )?parola(?= |$)(?! (?:a|al|alla|all|ai|agli|alle) ${CLERK})`, `ha la parola (?:il|la|l) (?!${CLERK})\\w+`,
    `la parola (?:al|alla|all|a) (?:\\w+ )?${ROLE}`, 'ha facolta']],
  ['lavori', 'vale', 'voto', ['(?:pongo|poniamo|metto|mettiamo) (?:\\w+ ){0,5}(?:in votazione|ai voti)', `${DECLARE} (?:\\w+ ){0,2}(?:apert|chius)[ao] (?:la )?votazione`,
    '(?:il consiglio|la commissione) approva', '(?:passiamo|procediamo|passo|procedo|si passa|si procede) (?:\\w+ ){0,2}(?:alla|al|con la|con il|a) (?:\\w+ )?(?:votazione|voto|votare)',
    'favorevoli (?:\\w+ ){0,4}contrari', `(?:${NUM}|voti) (?:voti )?favorevoli`, 'approvat[oa] (?:con|a|all) (?:\\w+ ){0,2}(?:voti|unanimita|maggioranza|votazione)', 'la votazione e (?:aperta|chiusa)', '(?:proposta|mozione|emendamento|deliberazione|delibera|risoluzione|ordine del giorno) e (?:\\w+ )?(?:approvat|respint)[ao]']],
  ['lavori', 'vale', 'verbale approvato', ['verbal[ei] (?:\\w+ ){0,4}(?:e|sono) (?:\\w+ )?approvat[oi]', 'approvat[oi] (?:il|i) (?:\\w+ )?verbal[ei]']],
  ['lavori', 'primo', 'benvenuto a un ospite', [`(?:do|diamo|porgo|rivolgo) (?:\\w+ ){0,2}benvenut[oa] (?:a|al|alla|all|ai|agli|alle) (?:\\w+ ){0,3}${GUEST}`]],
  ['lavori', 'apre', 'numero legale constatato', ['la seduta e (?:\\w+ )?valida', 'nomino (?:\\w+ ){0,3}scrutator[ei]']],
  // «passiamo la proposta agli uffici» hands a thing over
  ['lavori', 'punto', 'ordine del giorno', ['(?:passiamo|procediamo|proseguiamo) (?!(?:(?:ora|adesso|poi|subito|quindi|allora|dunque|anche|pure|invece|\\w+mente) )*(?:la|il|l|le|i|gli|una?|quest[aeio]|quel\\w*) )(?:\\w+ ){0,4}(?:punto|proposta|ordine del giorno|interrogazion[ei]|mozion[ei])']],
  ['commiato', 'dubbio', 'commiato senza chiusura', ['vi (?:saluto|ringrazio) e vi \\w+', 'buon (?:lavoro|rientro|fine settimana)', '(?:buona|buon) (?:serata|giornata|pomeriggio|proseguimento|notte|domenica|pranzo|natale)', 'buone feste', 'arrivederci', 'alla prossima(?= grazie|$)']],
  ['richiesta', 'dubbio', 'sospensione chiesta', ['(?:chied\\w+(?! scusa)|propon\\w+|propong\\w+|richiest\\w+|domand\\w+) (?:(?!devo |dobbiamo )\\w+ ){0,6}(?:sospension[ei]|sospendere|pausa|interruzione|fermarci)']],
].map(([atto, come, forma, res]) => ({ atto, come, forma, res: res.map((r) => new RegExp(`(?<![\\w])(?:${r})(?![\\w])`, 'g')) }));

/** Acts said in two breaths, on a sentence and the next: the same columns, with the two parts. */
const CHAINS = [
  ['vale', 'voto', /(?:^| )favorevol[ei]$/, /^(?:chi e )?contrari/],
  ['vale', 'parola data e presa', new RegExp(`(?:^| )${ROLE}(?: \\w+){0,4}$`), /^(?:(?:si|bene|buongiorno|buonasera|grazie) ){0,3}grazie (?:\w+ )?president/],
];
/** Of the two acts that open or resume a sitting nobody declares open, which can be the first and which
 *  the second, by the state they are heard in; `dichiarato` is a closure. Said here alone. */
const FIRST = { mai_aperta: ['vale', 'primo', 'apre', 'punto', 'cortesia'], sospesa: ['vale', 'primo', 'punto'] };
const SECOND = { mai_aperta: ['vale', 'apre', 'punto', 'dichiarato'], sospesa: ['vale', 'punto', 'dichiarato'] };
/** The floor given with a «prego» and a name: a courtesy. */
const NAME = '(?: (?!si |qui|qua|venga|vieni|entri|passi|pure|avanti|accomod|sied)\\w{3,}){1,3}';
const PLEASE = new RegExp(`(?:^| )(?:prego (?:consiglier[ae]|assessor[ea])${NAME}|(?:consiglier[ae]|assessor[ea])${NAME} prego)$`);

/* ----- the net: a word of stopping near the sitting is an exit, unless the closed list below
 * explains it (WORKSTREAM_A, section 5, «La rete») ------- */

const STOP = new RegExp('(?<!\\w)(?:s[ou]s?pe(?!tt|r)[nszt]\\w*|int+er+(?:omp|ott|uz)[a-z]+|ferm(?:o|i|a|iamo|iamoci|ano|are|arci|arsi|ato|ati|eremo)|paus[ae]|[ck]h?iu[ds]\\w*|termin(?!e\\b|i\\b)\\w+|conclu\\w+|fini(?:to|ta|ti|te|sce|scono|sco|amo|amola|re|ra|ranno|remo)|rinvi\\w*|tolg\\w+|togli\\w+|tolt\\w+|sciol\\w+|sciog\\w+|lev(?:a|o|iamo|ata)|decade|decaduta|cade|desert[ao]|evacu\\w+|(?:ri)?aggiorn(?:o|a|iamo|ano|ata|ati|ato)|rimand(?:o|iamo|at[ao]|are)|spost(?:o|iamo|at[ao])|slitt\\w+|esaurit[aoi]|blocc(?:o|a|hiamo|ano|at[aoi])|annull(?:o|iamo|at[ao])|riconvoc(?:o|hiamo|at[ao]))(?!\\w)', 'g');
const NEAR_BODY = new RegExp(`(?<!\\w|(?:ordine|programma|calendario) (?:dei|del) )${BODY}(?!\\w)`, 'g');
/** The stops that need no word of the sitting: the first person or the impersonal, no object. */
const WE_STOP = /^(?:s[ou]s?pend(?:o|iamo|ere[im]o?|iamoci)|int+er+omp(?:o|iamo|iamoci|ere[im]o?)|ferm(?:iamo|iamoci|arci|eremo|erei)|chiud(?:o|iamo|iamola|erei)|conclud(?:o|iamo|erei)|termin(?:o|iamo)|fini(?:sco|amo|amola)|rinvi(?:o|amo|eremo)|aggiorniamo|sciogliamo|togliamo)$/;
const WE_MUST = /(?:^| )(?:devo|dobbiamo|possiamo|posso|vorrei|vogliamo|bisogna|occorre|direi di|proporrei di|tocca|conviene|costrett[oaie] a)(?: \w+)? \w+(?:ere|are|ire|arci|ersi|arsi)$/;
const WE_ASK = /(?:^| )(?:chied|chiest|propon|propong|propost|richiest)\w* (?:\w+ ){0,3}?di(?: \w+)? (?:sospend|interromp|ferm)\w+$/;
const WE_DECLARE = new RegExp(`(?:^| )${DECLARE}(?: \\w+)? \\w+[oai]$`);
const WE_HAVE = /(?:^| )(?<!(?:^| )(?:l|lo|la|li|le|ne|(?<!direi |credo |penso )che) )(?:abbiamo|siamo)(?: \w+)? \w+[oai]$/;
/** At the head of a sentence, with no subject: «è sospesa», «sospesa», «si sospende». */
const HEAD = /^(?:(?:e|viene|bene|allora|ok|quindi|per oggi|qui|ora|adesso|prego|colleghi) )*(?:(?!ferm)\w+[^aeiou\W][oai]|si \w+[ea])$/;
const HEAD_ENDS = new RegExp(`^(?:$| (?:per|alle|all|qui|fino|quindi|grazie|tutti|${NUM}|${TIME})(?: |$))`);
/** What makes a stop of something else: the object after the verb, or what the speaker ends with. A
 *  transcription without punctuation says no more than this. */
const OBJECT = new RegExp(`^ (?:(?:\\w+mente|anche|pure|subito|ora|adesso|quindi|allora|qui) )*(?:il|lo|la|l|i|gli|le|un|uno|una|questo|questa|questi|queste|quel\\w*|ogni|tutt[oaie]) (?!${TIME}|${BODY}|quarto|paio)\\w`);
const ENDS_WITH = /^ (?:\w+ )?(?:con|\w+[aei]ndo|sul\w*|su|dicendo) (?!i saluti|gli auguri)/;
/** The speaker who goes on after «concludo», with nothing of the sitting in what follows. */
const GOES_ON = /^(?: \w+){5}/;
const LASTS = new RegExp(`^(?: \\w+){0,3} (?:per )?${NUM} ${TIME}`);

/** The closed list. Each entry is one thing that is not the sitting stopping. */
const WORKS_NOUN = '(?:cantier|scuol|strad|parc[oh]|giardin|marciapied|asfalt|manutenzion|ristrutturazion|riqualificazion|rifaciment|ripristin|bonific|scav|potatur|fogn|metro|tranvi|pont[ei]\\b|edifici|palestr|mercat|acquedott|illuminazion|restaur|demolizion|ampliament|realizzazion|costruzion|ciclabil|sottopass|rotatori|ferrovi|piscin|ospedal|impiant)';
const WORKS_AFTER = new RegExp(`^ (?:(?:stradali|pubblici|edili|idraulici|elettrici|fognari)(?: |$)|(?:di|del|della|dello|dell|dei|delle|degli|nel|nella|nei|nelle|sul|sulla|sulle|al|alla) (?:\\w+ )?${WORKS_NOUN})`);
const STREET_AFTER = /^[ ,](?:di|in|su|a|della|di questa) (?:[Vv]ia(?:le)?|[Pp]iazz\w+|[Ll]argo|[Vv]icolo|[Cc]orso) [A-Z]/;
const THING = '(?:votazion|voto|discussion|dibattit|deliber|propost|punt[oi]\\b|emendament|mozion|risoluzion|iscrizion|intervent|piattaform|direttiv|parentes|capitol|argoment|question|pratic|band[oi]\\b|gar[ae]\\b|bilanci|accord[oi]\\b|scuol|strad|cantier|centr|serviz|sportell|ufficio|uffici\\b|fermat|linea|line[ea]\\b)';
const THING_AFTER = new RegExp(`^ (?:(?!a )\\w+ )?(?:la|il|le|l|i|gli|lo|una|un|questa|questo|quella|quel|sulla|della|dell|del|dei|delle|alla) (?:\\w+ )?${THING}\\w*`);
const THING_BEFORE = new RegExp(`(?:^| )${THING}\\w*(?:(?: \\w+){0,3} (?:e|viene|sono|vengono|era|erano|resta|rimane|ha|hanno|stat\\w)(?: \\w+)?)?$`);
const AND_THE_SITTING = new RegExp(`^(?: \\w+){0,4} e (?:\\w+ )?(?:la|il|i|questa) ${BODY}`);
const NOT = /(?:^|[ ,])(?:non|senza)(?: (?:e|viene|sono|si|ci|la|l|lo|ha|hanno|abbiamo|ho|puo|possiamo|voglio|vogliamo|dobbiamo|devo|intendo|intendiamo|sara|dichiaro|dichiariamo))*$/i;
const IF = new RegExp(`(?:^|[ ,])(?:se|quando|qualora)(?: (?:la|il|i|l|questa|questo|e|viene|sono|si|ci|${BODY}))*$`, 'i');
const PAST = /(?:^| )(?:ha|hanno|aveva|avevano|era|erano|fu|venne|vennero|(?:e|sono|era|erano) stat[aoi])(?: \w+){0,2}$/;
const SUBJECT = /(?:^| )(?:il|la|lo|l|i|gli|le|questa|quella) \w+(?: \w+){0,4}$/;
const PAST_DATE = new RegExp(`(?:^| )(?:ieri|scors[aoi]|(?:mes[ei]|ann[oi]|settiman[ae]|giorni) fa|nel (?:19|20)\\d\\d|\\d{1,2} ${MONTH}|(?:a|ad|di|nel mese di) ${MONTH})(?: |$)`);
const SPEAKER = /^(?:concludo|chiudo|termino|finisco)[ ,](?:(?:quindi|e|subito|davvero|veramente|velocemente)[ ,])?(?:\w+[aei]ndo(?:vi|lo|la|mi|ci)?|con|presidente|il mio|l intervento|questo|la mia|sul|sulla|su)(?:[ ,]|$)/;
const GOODBYE = new RegExp(`(?<!\\w)(?:${BODY}|${TIME}|qui|oggi|tutti|auguri|buon\\w*|arrivederci|rived\\w+|vediamo)(?!\\w)`);
const FAR = new RegExp(`^(?: \\w+){0,3} (?:da (?:\\w+ ){0,2}(?:mes[ei]|ann[oi]|tempo|settiman[ae])|(?:entro|a|nel|per|prima di)(?: la| il| l| fine| fine di)* (?:${MONTH}|20\\d\\d|estate|primavera|autunno|inverno|anno|mese))(?: |$)`);

/** A suspension somebody speaks of: it may have begun before, unheard. */
const TOLD = 'una sospensione di cui si parla';

/** Whether the closed list explains the stop at `at`…`to` of the sentence. `body`: the word of the
 *  sitting near it, or none; `form`: it is a form of the act itself, not only the net. */
function harmless(s, at, to, body, form) {
  const word = s.low.slice(at, to);
  const before = s.raw.slice(0, at).replace(/[ ,]$/, (c) => (c === ',' ? ',' : ''));
  const plain = s.low.slice(0, at).trimEnd();
  const after = s.low.slice(to);
  const declared = new RegExp(`${DECLARE} (?:\\w+ ){0,4}$`).test(`${plain} `);
  if (!s.asks && NOT.test(before)) return true;
  if (!s.asks && IF.test(before) && !LASTS.test(after) && after.replace(new RegExp(`(?: (?:per|qui|ora|adesso|grazie|prego|presidente|la|i|il|${NUM}|${TIME}|${BODY}))`, 'g'), '').trim().split(' ').length >= 2) return true;
  if (/^(?:fermo|ferma)$/.test(word) && /^ restando/.test(after)) return true;
  if (/^ferm/.test(word) && /(?:^| )mi$/.test(plain)) return true;
  if (/^paus/.test(word) && /^ (?:estiv|natalizi|pasqual|scolastic|didattic)/.test(after)) return true;
  if (PAST.test(plain) && SUBJECT.test(plain) && PAST_DATE.test(s.low)) return true;
  const subject = new RegExp(`(?<!\\w)${BODY}(?: (?:si|e|viene|sono|va|ci|quindi|ora|qui|resta|rimane|odiern\\w|municipale))*$`).test(plain);
  const own = !subject && !new RegExp(`^ (?:(?!\\w+ndo)\\w+ )?${DET}${BODY}`).test(after);
  if (/^(?:conclu|chiu|termin|fini)/.test(word)) {
    if (own && SPEAKER.test(s.raw.slice(at).toLowerCase())) return true;
    if (own && !body && /^(?:concludo|chiudo|termino|finisco)$/.test(word) && GOES_ON.test(after) && !GOODBYE.test(firstWords(after, 8))) return true;
    if (own && /(?:^| )(?:(?:per|vado a|mi avvio a|sto per) (?:concludere|chiudere|terminare|finire)|(?:in|mi avvio alla) conclusione|(?:ho|avrei|avevo)(?: \w+)? (?:finito|concluso|terminato|chiuso))$/.test(`${plain} ${word}`)) return true;
    if (body && body.word === 'lavori' && !declared && /(?:anno|ranno|ra|(?:saranno|dovranno|dovrebbero) \w+)$/.test(`${plain.split(' ').pop()} ${word}`) && FAR.test(after)) return true;
  }
  if (/^ferm/.test(word) && FAR.test(after)) return true;
  if (body && body.word === 'lavori' && !declared) {
    const rest = s.low.slice(Math.max(to, body.to));
    if (WORKS_AFTER.test(s.low.slice(body.to)) || WORKS_AFTER.test(rest) || STREET_AFTER.test(s.raw.slice(body.to)) || STREET_AFTER.test(s.raw.slice(Math.max(to, body.to)))) return true;
  }
  if (/^rinvi/.test(word) && !!body && /(?:^| )(?:in|alla|dalla|nella|al|nel)$/.test(s.low.slice(0, body.from).trimEnd())) return true;
  if (form || !own) return false;
  // a thing named before a first person («con gli uffici, sospendiamo») is not what stops
  return (THING_AFTER.test(after) || (THING_BEFORE.test(plain) && !WE_STOP.test(word))) && !LASTS.test(after) && !AND_THE_SITTING.test(after);
}

/* ----- when an opening, a resumption or an act of the sitting is said for now ------- */

const QUOTED = /(?:^| )(?:diss\w+|(?:ha|hanno|aveva|avevano|avete|hai) detto|dic(?:e|ono|eva|evano|endo che)|legg(?:o|e|iamo|endo)|scritt[oa]|ricord\w+|frase|formula|(?:altra|scorsa|ultima|prima) volta|come quando|ieri|scors[aoi])(?: |$)/;
const LATER = new RegExp(`(?:^| )(?:(?:tra|fra) (?:\\w+ ){0,2}(?:${TIME}|poco|breve)|dopodomani|domani|prossim[aoi]|(?<!di |oggi |odierna |odierno )${WEEKDAY})(?: |$)`);
const LATER_DETTO = new RegExp(`(?:^| )(?:tra|fra|dopo|poi|piu tardi|quando|appena|finche|entro|a breve|stasera|pomeriggio|(?:alle|all|verso le|dalle) (?:ore )?${NUM}|se|solo|ancora|${MONTH})(?: |$)`);
const NOT_NOW = /(?:^| )(?:non|chi|ma|se|quando|qualora|appena|poi|che|prima di|mai|come)(?: \w+)?$/;
const NOT_NOW_DETTO = new RegExp(`(?:^| )(?:non|se|quando|qualora|appena|finche|poi|dopo|prima|tra|fra|rientro|ritorno|ripresa|(?:alle|all|verso le|dalle) (?:ore )?${NUM}|a (?:minuti|momenti|breve)|forse|magari|dobbiamo|possiamo|potremmo|vorre\\w+|vogliamo|bisogna|speriamo|aspettiamo|che|voi|loro)(?: |$)`);
const WAY_BACK = /(?:^| )(?:poi|dopo|al rientro|alla ripresa|al ritorno|piu tardi|prima di|domani)(?: |$)/;
/** A meeting that is not the sitting: it opens nothing, and says that the sitting is not going on. */
const ANOTHER = new RegExp(`^ (?:\\w+ )?(?:(?:di|del|dello|della|delle|dell|dei|degli|con|tra|fra) (?:\\w+ )?(?:(?:capi|capo)?grupp[oi]|comitat[oi]|cittadini|genitori|president[ei]|presidenza|giunta|maggioranza|minoranza|opposizion[ei]|uffici)(?!\\w))`);
/** The works are works, the meeting is another meeting, the council is an advice. */
const NOT_THE_SITTING = /^ (?:(?:di|del|della|dello|dell|dei|delle|degli|d|in|su|sul|sulla|sulle|per|presso|stradali|pubblici|edili|al|alla|a|agli|ai|con|tecnic\w+|preparatori\w)(?: |$))(?!(?:\w+ ){0,2}(?:consiglio|seduta|commissione|assemblea|aula|oggi|giornata|municipi\w+|ore|il punto|il primo|l ordine|la discussione|le interrogazioni))/;

const lastWords = (t, n) => t.trim().split(' ').slice(-n).join(' ');
const firstWords = (t, n) => ` ${t.trim().split(' ').slice(0, n).join(' ')}`;

/** 'ora', 'dopo' (announced for later) or null (asked, denied, supposed, told). */
function saidWhen(s, from, to, come) {
  const before = s.low.slice(0, from).trimEnd();
  const after = firstWords(s.low.slice(to), 7);
  if (s.asks || QUOTED.test(lastWords(before, 8))) return null;
  if (LATER.test(after) || LATER.test(lastWords(before, 8))) return 'dopo';
  if (NOT_NOW.test(before)) return null;
  if (come === 'detto') {
    if (LATER_DETTO.test(after)) return 'dopo';
    if (NOT_NOW_DETTO.test(lastWords(before, 10))) return null;
  } else if (come !== 'dichiarato' && WAY_BACK.test(lastWords(before, 8))) return null;
  return 'ora';
}

const fold = (w) => w.normalize('NFD').replace(/\p{M}+/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const round = (s) => Math.round(s * 100) / 100;
const minute = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const ABBREVIATION = /^(?:\p{L}|nr|art|on|dott|sig|prot|avv|ing|arch|dr|pag|cons)\.$/iu;

/** The sentences: `low` the folded text, `raw` the same length with its capitals and a comma for
 *  the space after one, `at` where each word begins, `asks` for a question. */
function sentencesOf(words) {
  const out = [];
  let s = null;
  words.forEach((w, i) => {
    const f = fold(w[2]);
    const ends = i && ((/[.!?…]["»”)]*$/.test(words[i - 1][2]) && !ABBREVIATION.test(words[i - 1][2])) || w[0] - words[i - 1][1] >= BREATH_S);
    if (!s || ends) { s = { raw: '', at: [], asks: false, comma: false }; out.push(s); }
    if (f) {
      if (s.raw) s.raw += s.comma ? ',' : ' ';
      s.at.push([s.raw.length, i]);
      s.raw += f;
    }
    s.comma = /[,;:]$/.test(w[2]);
    if (/\?/.test(w[2])) s.asks = true;
  });
  return out.filter((x) => x.raw).map((x) => Object.assign(x, { low: x.raw.toLowerCase().replace(/,/g, ' '), long: x.at.length }));
}
const wordAt = (s, pos) => { let k = 0; while (k + 1 < s.at.length && s.at[k + 1][0] <= pos) k += 1; return s.at[k][1]; };

/** The words of the sitting said in `from`…`to` of a sentence, and the one nearest to a stop. */
const bodiesOf = (s, from, to) => [...s.low.slice(from, to).matchAll(NEAR_BODY)].map((b) => ({ word: b[0], from: from + b.index, to: from + b.index + b[0].length }));
function nearest(s, at) {
  const place = (pos) => s.at.findIndex(([p]) => p >= pos);
  return bodiesOf(s, 0, s.low.length).filter((b) => !OTHER_BODY.test(s.low.slice(b.from))).map((b) => Object.assign(b, { far: Math.abs(place(b.from) - place(at)) }))
    .filter((b) => b.far <= NEAR).sort((a, b) => a.far - b.far)[0];
}

/** The acts heard, in order: { atto, come, forma, i, j } on the words `i`…`j`. */
function actsOf(words) {
  const sentences = sentencesOf(words);
  const all = [];
  sentences.forEach((s, k) => {
    const found = [];
    const add = (from, to, atto, come, forma) => found.push({ atto, come, forma, from, to, i: wordAt(s, from), j: wordAt(s, to - 1) });
    const covered = [];
    for (const f of FORMS) {
      for (const re of f.res) {
        for (const m of s.low.matchAll(re)) {
          const from = m.index;
          const to = from + m[0].length;
          if (['apertura', 'ripresa', 'lavori'].includes(f.atto)) {
            const place = f.atto === 'lavori' ? null : bodiesOf(s, from, to).shift();
            if (f.atto === 'lavori') covered.push([from, to]);
            else if (place && (ANOTHER.test(s.low.slice(place.to)) || OTHER_BODY.test(s.low.slice(place.from)))) {
              if (saidWhen(s, from, to, f.come) === 'ora') add(from, to, 'sospensione', 'dubbio', 'un\'altra riunione che comincia');
              continue;
            }
            else if (f.come === 'detto' ? NOT_THE_SITTING.test(s.low.slice(to)) : /^ (?:solo )?(?:a|al|ai|agli)(?: |$)/.test(s.low.slice(to))) continue;
            const when = saidWhen(s, from, to, f.come);
            if (when === 'ora') add(from, to, f.atto, f.come, f.forma);
            else if (when === 'dopo' && f.atto === 'ripresa') add(from, to, 'sospensione', 'dubbio', 'ripresa annunciata');
            continue;
          }
          const stop = [...m[0].matchAll(STOP)].pop();
          const at = from + (stop ? stop.index : 0);
          // the stop of something else is asked: the net says so too
          if (f.atto === 'richiesta' && harmless(s, at, at + stop[0].length, nearest(s, at), false)) continue;
          covered.push([from, to]);
          if (['sospensione', 'chiusura'].includes(f.atto) && f.come === 'dichiarato') {
            const body = bodiesOf(s, from, to).pop();
            if (harmless(s, at, at + (stop ? stop[0].length : 1), body, true)) continue;
            const sure = !s.asks && !QUOTED.test(lastWords(s.low.slice(0, from), 8)) && !NOT_NOW.test(s.low.slice(0, from).trimEnd()) && !/^ (?:quando|se) /.test(s.low.slice(to));
            add(from, to, sure ? f.atto : 'sospensione', sure ? f.come : 'dubbio', sure ? f.forma : `${f.atto} detta in modo dubbio`);
          } else {
            add(from, to, f.atto, f.come, f.forma);
          }
        }
      }
    }
    for (const [come, forma, one, two] of CHAINS) {
      const next = sentences.slice(k + 1, k + 3).some((x) => two.test(x.low));
      const m = next && one.exec(s.low);
      if (m && saidWhen(Object.assign({}, s, { asks: false }), m.index, s.low.length, come) === 'ora') add(m.index, s.low.length, 'lavori', come, forma);
    }
    const please = PLEASE.exec(s.low);
    if (please && !s.asks) add(please.index, s.low.length, 'lavori', 'cortesia', 'parola data con un «prego»');
    // the net
    for (const m of s.low.matchAll(STOP)) {
      const from = m.index;
      const to = from + m[0].length;
      if (covered.some(([a, b]) => from >= a && to <= b)) continue;
      const near = nearest(s, from);
      // a sentence cut short by the transcription looks at the one before
      const cut = !near && s.long <= 3 && k > 0 && new RegExp(`(?<!\\w)${BODY}(?: (?:e|viene|sono|quindi))*$`).test(sentences[k - 1].low);
      const plain = s.low.slice(0, from).trimEnd();
      const after = s.low.slice(to);
      const noun = /^(?:s[ou]s?pension|interruzion|paus)/.test(m[0]);
      const here = `${plain} ${m[0]}`.trim();
      const asked = WE_ASK.test(here);
      const alone = noun
        ? /^paus/.test(m[0]) || (!/^ d(?:el|ella|ello|ei|elle|egli|ell|i (?!\w+ minut)) ?/.test(after) && (s.raw[to] === ',' || /^(?:$| (?:e|per|tecnic|brev|richiest|di) ?)/.test(after) || /(?:^| )(?:minut\w+|attimo|secondo|ora|po|breve|piccola|(?:dopo|durante|facciamo) (?:la|una|questa))(?: di)?$/.test(plain)))
        : (WE_STOP.test(m[0]) || WE_MUST.test(here) || asked || WE_DECLARE.test(here) || WE_HAVE.test(here) || (HEAD.test(here) && HEAD_ENDS.test(after))) && (s.raw[to] === ',' || !OBJECT.test(after)) && !(/^(?:chiu|conclu|termin|fini)/.test(m[0]) && ENDS_WITH.test(after));
      if (!near && !cut && !alone) continue;
      if (harmless(s, from, to, near)) continue;
      const told = noun && /(?:^| )(?:la|questa|nostra)(?: \w+)?$/.test(plain);
      if (asked) add(from, to, 'richiesta', 'dubbio', 'sospensione chiesta');
      else add(from, to, 'sospensione', 'dubbio', told ? TOLD : near || cut ? 'la seduta detta ferma' : 'una fermata detta senza oggetto');
    }
    const yes = /^(?:\w+ ){0,3}?(?:va bene|d accordo)(?= |$)|(?<!\w)(?:conced\w+|concess\w+|accolt\w+)/.exec(s.low) || (s.long <= 6 && new RegExp(`${NUM} ${TIME}`).exec(s.low));
    if (yes) add(yes.index, yes.index + yes[0].length, 'consenso', 'dubbio', 'sospensione chiesta e concessa');
    found.sort((a, b) => a.from - b.from || b.to - a.to);
    // two forms of one act on the same words are one act: a secret sitting, or else the surer one
    const surer = (a) => (a.forma === SECRET ? 0 : a.come === 'dichiarato' ? 1 : 2);
    const same = (a, b) => b.atto === a.atto || (a.atto === 'sospensione' && a.come === 'dubbio' && b.atto === 'chiusura');
    all.push(...found.filter((a) => !found.some((b) => b !== a && same(a, b) && b.to > a.from && b.from < a.to &&
      (surer(b) < surer(a) || (surer(b) === surer(a) && found.indexOf(b) < found.indexOf(a))))));
  });
  return all;
}

/** What a person can hear at a minute the program doubts of (DEC-052, 3B), and the state it says: a break
 *  stops the sitting, the roll with the start of it or a resumption starts it; a title read aloud or anything
 *  else is no act of the sitting, and the answer alone says whether it goes on. Who listened is a role, never a name. */
const ANSWERS = Object.freeze(['IN CORSO', 'FERMA']);
const START = 'appello e inizio';
const HEARD = Object.freeze({ [START]: 'IN CORSO', pausa: 'FERMA', ripresa: 'IN CORSO', 'titolo di un atto': null, altro: null });
const LISTENERS = Object.freeze(['owner', 'redazione']);
/** What was heard: a minute, a stretch from a minute up to `fino`, or the whole recording, and then every
 *  minute where the sitting starts or stops has its own mark. */
const EXTENTS = Object.freeze(['minuto', 'tratto', 'intero']);
const secondsOf = (mark) => { const x = /^(\d+):([0-5]\d)$/.exec(mark); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
/** A moment in UTC: `Date.parse` alone takes a name with a number after it for a date. */
const WHEN = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?Z$/;
/** The marks, checked and each once, with the minutes written as everywhere else. The messages say only the
 *  place of a mark, or its minute: it may have a name in it. */
function marksOf(heard, endS) {
  const out = [];
  for (const [i, m] of (heard || []).entries()) {
    const quanto = (m && m.quanto) || 'minuto';
    const good = m && secondsOf(m.minuto) !== null && secondsOf(m.minuto) <= endS && ANSWERS.includes(m.risposta) && [null, m.risposta].includes(HEARD[m.sentito]) &&
      LISTENERS.includes(m.chi) && WHEN.test(m.quando) && !Number.isNaN(Date.parse(m.quando)) && EXTENTS.includes(quanto) && (quanto !== 'tratto' || secondsOf(m.fino) !== null);
    if (!good) throw new Error(`ascolto_non_valido: numero ${i + 1}`);
    const minuto = minute(secondsOf(m.minuto));
    const fino = quanto === 'tratto' ? minute(secondsOf(m.fino)) : undefined;
    const twins = out.filter((x) => x.minuto === minuto && x.quanto === quanto);
    if (twins.some((x) => x.risposta !== m.risposta)) throw new Error(`ascolto_doppio: ${minuto}`);
    if (!twins.some((x) => x.fino === fino)) out.push(Object.assign({ minuto, risposta: m.risposta, sentito: m.sentito, quanto }, fino ? { fino } : {}, { chi: m.chi, quando: m.quando }));
  }
  const within = (m, x) => secondsOf(m.minuto) >= secondsOf(x.minuto) && secondsOf(m.minuto) < secondsOf(x.fino);
  const stop = out.find((m) => m.quanto === 'minuto' && m.risposta === 'FERMA' && out.some((x) => x.quanto === 'tratto' && x.risposta === 'IN CORSO' && within(m, x)));
  if (stop) throw new Error(`ascolto_contraddetto: ${stop.minuto}`); // a stretch that goes on has no stop in it
  return out;
}

/** The boundary of one recording. `start` is the state the previous part of a bound sitting ended
 *  in, `mai_aperta` for a recording that stands alone; a part after a closed one is heard as one
 *  that stands alone. `heard` is what a person heard: at that minute, and at no other, it takes the
 *  place of what the program heard, as an act declared; a stretch that goes on, in all of it. A silence is
 *  of all its minutes: heard going on in one of them, it stops nothing. No act of the program takes away a
 *  second that a person heard going on. */
function boundary(words, start, durationS, heard) {
  if (start && !STATES.includes(start)) throw new Error(`state_unknown: ${start}`);
  const first = !start || start === 'chiusa' ? 'mai_aperta' : start;
  const endS = words.reduce((t, w) => Math.max(t, w[1]), Number(durationS) || 0);
  const marks = marksOf(heard, endS);
  const whole = marks.some((m) => m.quanto === 'intero');
  const told = marks.filter((m) => m.quanto === 'minuto');
  const said = actsOf(words).map((a) => Object.assign({ s: words[a.i][0], end: words[a.j][1] }, a));
  /** The stretches that go on: in them nothing the program heard starts the sitting or stops it. */
  const goOn = whole ? [] : marks.filter((m) => m.quanto === 'tratto' && m.risposta === 'IN CORSO' && secondsOf(m.fino) > secondsOf(m.minuto));
  const inOne = (s) => goOn.some((m) => Math.floor(s) >= secondsOf(m.minuto) && Math.floor(s) < secondsOf(m.fino));
  const events = whole ? [] : said.filter((e) => !told.some((m) => m.minuto === minute(e.s)) && (!inOne(e.s) || e.atto === 'lavori'));
  const asked = events.filter((e) => e.atto === 'richiesta').map((e) => e.end);
  const afterAsking = (t) => asked.some((x) => x <= t && t - x <= ASKED_FOR_S);
  /** Whether a person heard the sitting go on inside this silence; a start or a resumption there says that
   *  it had stopped. A mark at its first minute takes its place whatever was heard. */
  const goesOn = (from, to) => marks.some((m) => {
    const a = secondsOf(m.minuto);
    if (m.risposta !== 'IN CORSO' || a >= Math.floor(to)) return false; // the second of the first word after it is not in it
    return a > from ? HEARD[m.sentito] === null : m.quanto === 'tratto' && secondsOf(m.fino) > from;
  });
  const silent = (from, to) => {
    if (whole || !(to - from >= SILENCE_S || (to - from >= SILENCE_ASKED_S && afterAsking(from)))) return;
    const e = { atto: 'silenzio', come: 'dubbio', forma: `${Math.round(to - from)} secondi senza parole`, s: from, end: to };
    said.push(e);
    if (!goesOn(from, to) && !told.some((m) => m.minuto === minute(from))) events.push(e);
  };
  let until = 0; // stretches may overlap (recording-text.js): the silence goes by the time, the text by its order
  for (const w of [...words].sort((a, b) => a[0] - b[0])) { silent(until, w[0]); until = Math.max(until, w[1]); }
  silent(until, endS);
  // `till`: the end of what was heard, with the words of the act there; `starts`: heard as the start or the
  // resumption that the program heard too; `unsaid`: stopped, and nobody says so
  for (const m of told.concat(goOn)) {
    const there = said.filter((e) => minute(e.s) === m.minuto);
    const at = there.length ? there[0].s : secondsOf(m.minuto);
    const shut = there.find((e) => e.atto === 'chiusura');
    const till = m.quanto === 'tratto' ? secondsOf(m.fino) : Math.max(Math.floor(at) + 1, ...there.filter((e) => e.atto !== 'silenzio').map((e) => e.end));
    events.push({ mark: m, atto: 'ascolto', come: 'dichiarato', forma: `ascolto: ${m.sentito}`, s: at, end: shut ? shut.end : at, till, going: m.risposta === 'IN CORSO', starts: HEARD[m.sentito] === 'IN CORSO' && there.some((e) => ['apertura', 'ripresa'].includes(e.atto)), shut: !!shut, unsaid: m.sentito === 'altro' && !shut && !there.some((e) => e.atto === 'sospensione' && e.come === 'dichiarato'), secret: there.some((e) => e.forma === SECRET) });
  }
  events.sort((a, b) => a.s - b.s);

  let state = first === 'segreta' ? 'sospesa' : first;
  let since = null; // when the open stretch began
  let proof = 0; // the last moment a formal act proves the sitting open
  let sure = 0; // the end of the last second, or stretch, that a person heard going on
  let left = null; // the last exit heard: when, whether doubtful
  let pending = null; // an act of the sitting that waits for the one that proves it
  let guessed = null; // the first open stretch nobody declared, since the last declared exit
  let secret = first === 'segreta';
  let closure = null;
  const open = [];
  const acts = [];
  const listen = [];
  const note = (e, atto, dubbio, motivo) => { const a = { atto, s: round(e.s), minuto: minute(e.s), forma: e.forma, desunto: !!motivo, dubbio, motivo: motivo || null }; acts.push(a); return a; };
  const hear = (e, motivo, fino) => listen.push(Object.assign({ s: round(e.s), minuto: minute(e.s), motivo }, fino === undefined ? {} : { fino: minute(fino) }));
  /** Somebody heard this stretch up to its end: that it goes on, or, when their mark ends it, that it stops. */
  const settled = (from, to, stopped) => whole || marks.some((m) => m.minuto === minute(from) && secondsOf(m.fino) >= Math.floor(to) && (m.risposta === 'IN CORSO' || stopped));
  const enter = (s) => { state = 'aperta'; since = s; proof = s; pending = null; secret = false; closure = null; };
  const back = () => Math.max(proof, sure);
  const leave = (e, s, to) => {
    if (since !== null) mute(s, e.atto === 'ascolto');
    if (since !== null && s > since) open.push([since, s]);
    since = null; state = to; left = { s, dubbio: e.come === 'dubbio', unsaid: !!e.unsaid };
    if (!left.dubbio && !e.unsaid) guessed = null;
  };
  /** Where a stretch nobody declared begins, when a person heard it go on: at its first second, or where they
   *  heard it start or resume; null when nobody did. */
  const heardFrom = (a, b) => { const x = events.find((e) => e.going && e.s < b && e.till > a); return !x ? null : HEARD[x.mark.sentito] === null ? a : x.s; };
  /** An open stretch where nothing formal is heard for so long: it stays, and somebody listens. */
  const mute = (s, stopped) => { if (s - proof > PROOF_S[1] && !settled(proof, s, stopped)) hear({ s: proof }, `${Math.round((s - proof) / 60)} minuti aperti senza un atto della seduta`, s); };
  const drop = () => { if (pending) hear(pending, `ripresa possibile: «${pending.forma}», senza un secondo atto che la provi`); pending = null; };
  /** After a closure or a secret sitting, or so soon after an exit, nothing but a declared act resumes. */
  const mustDeclare = (e) => state === 'chiusa' || secret || (left !== null && e.s - left.s < AGAIN_S);
  /** An act of the sitting while it is not open: the first of two resumes or opens it. */
  const undeclared = (e) => {
    if (pending && SECOND[state].includes(e.come) && e.s - pending.s >= PROOF_S[0] && e.s - pending.s <= PROOF_S[1]) {
      const p = pending;
      const what = state === 'mai_aperta' ? 'apertura' : 'ripresa';
      note(p, what, true, `${what} desunta: nessuno la dichiara, il primo atto della seduta è «${p.forma}» e lo prova «${e.forma}» al minuto ${minute(e.s)}`);
      // DEC-052, 2A: anybody can say it, so until there is a measure somebody listens to that minute too
      const passage = (x, which) => (state === 'sospesa' && x.come === 'punto' ? `${what} desunta: ${which} è il passaggio a un punto dell'ordine del giorno, e non si sa chi parla` : null);
      hear(p, passage(p, 'il primo atto') || `${what} desunta`);
      if (passage(e, '')) hear(e, passage(e, 'l\'atto che la prova'));
      if (guessed === null) guessed = open.length;
      enter(p.s);
      proof = e.end;
      return;
    }
    if (!FIRST[state].includes(e.come) || mustDeclare(e)) return;
    if (pending && e.s - pending.s > PROOF_S[1]) drop();
    if (!pending) pending = e;
  };

  /** A start or a resumption is declared: what nobody had declared before it was not the sitting, but for the
   *  stretches where a person heard it go on. */
  const withdraw = (e) => {
    if (guessed === null) return;
    open.push(...open.splice(guessed).map(([a, b]) => [heardFrom(a, b), b]).filter(([a]) => a !== null));
    since = since === null ? null : heardFrom(since, e.s);
    guessed = null;
    note(e, 'ripresa desunta tolta', true, 'dopo si sente un\'apertura o una ripresa dichiarata');
  };

  if (first === 'aperta') { note({ s: 0, forma: 'parte legata' }, 'continua', false, 'la parte precedente finisce a seduta aperta'); enter(0); }
  for (const e of events) {
    if (e.atto === 'ascolto') {
      if (e.starts) withdraw(e);
      if (e.going) sure = Math.max(sure, e.till);
      // that it goes on, or closes, proves the act that waits, as one declared; a start or a resumption says it had stopped
      if (pending && (e.going ? HEARD[e.mark.sentito] === null : e.shut)) undeclared(e);
      if (e.going && state === 'aperta' && since !== null) {
        mute(e.s);
        proof = Math.max(proof, e.s);
        continue;
      }
      drop();
      if (e.going) {
        note(e, state === 'mai_aperta' || e.mark.sentito === START ? 'apertura' : 'ripresa', false).ascolto = true;
        enter(Math.max(e.s, open.length ? open[open.length - 1][1] : 0));
      } else if (state === 'aperta' || (e.shut && state !== 'chiusa')) {
        // a closure or a secret sitting stays one: only a declared act, or a person, resumes after it
        const act = Object.assign(note(e, e.shut ? 'chiusura' : 'sospensione', false), { ascolto: true });
        leave(e, e.end, e.shut ? 'chiusa' : 'sospesa');
        closure = { act, after: 0 };
      }
      secret = !e.going && (secret || e.secret);
      continue;
    }
    if (e.atto === 'commiato' || (e.atto === 'consenso' && !afterAsking(e.s))) continue;
    if (e.atto === 'apertura' || e.atto === 'ripresa' || (e.atto === 'accenno' && state === 'aperta')) {
      if (e.come === 'detto' && state !== 'aperta' && mustDeclare(e)) {
        hear(e, `ripresa possibile: detta e non dichiarata, ${state === 'chiusa' ? 'dopo una chiusura' : secret ? 'dopo una seduta segreta o la diretta fermata' : 'subito dopo la sospensione'}`);
        continue;
      }
      if (e.atto !== 'accenno') withdraw(e);
      if (state === 'aperta' && since !== null) {
        note({ s: back(), forma: 'ripresa senza sospensione' }, 'sospensione', true, `al minuto ${minute(e.s)} si sente «${e.forma}» e nessuna sospensione si è sentita`);
        leave({ come: 'dubbio' }, back(), 'sospesa');
      }
      drop();
      if (state === 'chiusa') hear(e, 'riapertura dopo una chiusura');
      note(e, state === 'mai_aperta' || e.atto === 'apertura' ? 'apertura' : 'ripresa', e.atto === 'accenno', state === 'mai_aperta' && e.atto === 'ripresa' ? 'la prima cosa che si sente è una ripresa dichiarata' : null);
      enter(e.s);
    } else if (e.atto === 'accenno') {
      continue;
    } else if (e.atto === 'lavori') {
      if (state === 'aperta') { if (e.come !== 'cortesia') { mute(e.s); proof = e.end; } }
      else if (state !== 'chiusa') undeclared(e);
      else if (e.come !== 'cortesia') {
        note(e, 'atto dopo la chiusura', true, 'resta fuori: dopo una chiusura riapre solo un atto dichiarato');
        closure.after += 1;
        if (!closure.act.dubbio && !closure.act.ascolto && (closure.after >= 2 || e.s - closure.act.s >= LATE_S)) {
          Object.assign(closure.act, { dubbio: true, motivo: `dopo si sentono atti della seduta, il primo dubbio al minuto ${minute(e.s)}` });
          hear(closure.act, 'chiusura contraddetta da atti della seduta sentiti dopo');
        }
      }
    } else if (e.atto === 'chiusura') {
      if (state === 'mai_aperta' || state === 'sospesa') undeclared(e);
      if (state === 'chiusa') continue;
      const act = note(e, 'chiusura', false);
      drop();
      leave(e, e.end, 'chiusa');
      closure = { act, after: 0 };
    } else { // a suspension, declared or doubtful, or a silence
      if (e.forma === SECRET) secret = true;
      if (state === 'aperta') {
        note(e, 'sospensione', e.come === 'dubbio', e.atto === 'silenzio' ? 'silenzio lungo a seduta aperta' : null);
        if (e.atto === 'richiesta') hear(e, 'pausa chiesta o proposta: da qui il testo resta fuori, fino a un atto della seduta');
        leave(e, e.forma === TOLD ? back() : e.s, 'sospesa');
      } else {
        drop();
        if (e.come === 'dichiarato' && state !== 'chiusa') note(e, 'sospensione', false);
        if (e.come === 'dichiarato' && left && left.unsaid) guessed = null;
        if (e.atto !== 'silenzio') left = { s: e.s, dubbio: e.come === 'dubbio' };
      }
    }
  }
  // nobody closes it: a farewell with no formal act after it ends what is sure
  const farewell = state === 'aperta' && events.find((e) => e.atto === 'commiato' && e.s >= proof);
  if (farewell) {
    note(farewell, 'sospensione', true, 'un commiato, e nessun atto della seduta dopo');
    leave(farewell, farewell.s, 'sospesa');
  }
  drop();
  const last = state;
  if (since !== null) leave({}, endS, state);
  if (marks.some((m) => m.quanto === 'intero' && (m.risposta === 'IN CORSO') !== (last === 'aperta'))) throw new Error('ascolto_incompleto: tutta la registrazione');
  if (last === 'aperta' && !settled(endS, endS)) hear({ s: endS }, 'la registrazione finisce a seduta aperta', endS);
  const out = { stato_iniziale: first, stato_finale: secret && last !== 'chiusa' ? 'segreta' : last, atti: acts.sort((a, b) => a.s - b.s), aperta: open.map(([a, b]) => ({ da_s: round(a), a_s: round(b) })),
    fuori: outside(open, acts, first, endS), da_ascoltare: listen };
  return marks.length ? Object.assign(out, compared(marks, events, boundary(words, start, durationS))) : out;
}

/** The marks as they stay in the file, each with what the program alone had asked there and whether it had
 *  said the same, of a stretch in every part of it; `programma`, the open stretches without them. It is the measure of DEC-052. */
function compared(marks, events, alone) {
  const inside = (s) => alone.aperta.some((x) => s >= x.da_s && s < x.a_s);
  const allIn = (a, b) => alone.aperta.some((x) => Math.floor(x.da_s) <= a && x.a_s >= b);
  const allOut = (a, b) => (a === b ? !allIn(a, b) : !alone.aperta.some((x) => x.da_s < b && Math.floor(x.a_s) > a));
  return { ascolto: marks.map((m) => {
    const asked = alone.da_ascoltare.find((x) => x.minuto === m.minuto && !x.fino === (m.quanto === 'minuto'));
    const goes = m.risposta === 'IN CORSO';
    const same = m.quanto === 'intero' ? null : m.quanto === 'tratto' ? (goes ? allIn : allOut)(secondsOf(m.minuto), secondsOf(m.fino))
      : inside(round(events.find((x) => x.mark === m).end)) === goes;
    return Object.assign({}, m, { motivo: asked ? asked.motivo : null, come_il_programma: same });
  }), programma: alone.aperta };
}

/** What stays out: that it exists, when and how long, never a word (the same section 2). */
function outside(open, acts, first, endS) {
  const out = [];
  let from = 0;
  for (const [a, b] of open.concat([[endS, endS]])) {
    if (a - from >= 1) {
      const before = from === 0 && first !== 'aperta' ? null : acts.filter((x) => x.s <= from + 1 && ['sospensione', 'chiusura'].includes(x.atto)).pop();
      out.push({ da_s: round(from), a_s: round(a), durata_s: Math.round(a - from), tipo: before && before.atto === 'chiusura' ? 'dopo la chiusura' : from === 0 && first === 'mai_aperta' ? 'prima dell\'apertura' : 'sospensione' });
    }
    from = b;
  }
  return out;
}

/** The text of the open sitting, a `[mm:ss]` mark at least every ten seconds of speech (the grain of
 *  tools/sources-study/report2/SPECIFICA_VIDEO.md), and a new one where a stretch goes back in time. */
function openText(words, open) {
  const lines = [];
  for (const { da_s: a, a_s: b } of open) {
    let mark = null;
    for (const [s, , w] of words) {
      if (s < a || s >= b) continue;
      if (mark === null || s < mark || s - mark >= LINE_S) { lines.push(`[${minute(s)}]`); mark = s; }
      lines[lines.length - 1] += ` ${w}`;
    }
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { STATES, ANSWERS, HEARD, LISTENERS, EXTENTS, SILENCE_S, SILENCE_ASKED_S, ASKED_FOR_S, AGAIN_S, PROOF_S, LATE_S, BREATH_S, minute, actsOf, boundary, openText };
  return;
}

/* n8n Code node, "Run Once for Each Item" — the adapter. It reads `text` (recording-text.js),
 * `start_state`, `duration_s` and `ascolto`, what a person heard, if anybody did; it writes `confine`, `testo` (empty when no formal act opens the
 * sitting), its words and its SHA-256, and drops `text`: the whole text goes no further. */
const words = $json.text.words;
const b = boundary(words, $json.start_state, $json.duration_s, $json.ascolto);
const testo = openText(words, b.aperta);
Object.assign($json, { confine: b, testo, transcript_source: $json.text.transcript_source, parole_testo: words.length,
  parole_seduta: testo ? testo.replace(/^\[\d+:\d\d\] /gm, '').split(/\s+/).filter(Boolean).length : 0,
  transcript_sha256: testo ? crypto.createHash('sha256').update(testo, 'utf8').digest('hex') : null, text: null });
return $input.item;
