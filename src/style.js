// Feuille de style commune à toutes les pages.

export const STYLE = `
@font-face{font-family:Outfit;src:url("/polices/outfit.woff2") format("woff2");font-weight:400 700;font-display:swap}
@font-face{font-family:Barlow;src:url("/polices/barlow-regular.woff2") format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:Barlow;src:url("/polices/barlow-medium.woff2") format("woff2");font-weight:500;font-display:swap}
@font-face{font-family:Barlow;src:url("/polices/barlow-semibold.woff2") format("woff2");font-weight:600 700;font-display:swap}
@font-face{font-family:"Atkinson Mono";src:url("/polices/atkinson-hyperlegible-mono.woff2") format("woff2");font-weight:200 800;font-display:swap}

:root{
  --titre:Outfit,"Century Gothic",Arial,sans-serif;
  --sans:Barlow,Bahnschrift,Arial,sans-serif;
  --mono:"Atkinson Mono",ui-monospace,Consolas,"Liberation Mono",monospace;
  --noir:#0c0d0f; --carbone:#17181b; --graphite:#222327;
  --creme:#f5f0e1; --papier:#fcf9f1; --papier-2:#f8f4e8; --sable:#ebe5d3;
  --encre:#222327; --encre-2:#44443f; --encre-3:#55554e; --doux-nuit:#b9b5a8;
  --filet:#d9d3c2; --trait:#222327;
  /* Calculées par ui.js depuis la couleur de l'établissement. */
  --signal:#439be7; --signal-chant:#12558f; --accent:#12558f;
  --attente:#754600; --attente-fond:#fdeecb;
  --fait:#1f5c3b; --fait-fond:#e2efdc; --clos:#55554e;
  --anomalie:#96283a; --anomalie-fond:#fbe6e3;
  --r-s:8px; --r-m:10px; --r-l:12px;
  --bord:clamp(16px,3.2vw,56px);
  --marge:max(var(--bord),calc((100vw - 2100px)/2));
  --tirets:linear-gradient(90deg,var(--encre) 0 64px,transparent 64px 72px,var(--accent) 72px 104px,transparent 104px 112px,var(--encre) 112px);
}
*{box-sizing:border-box}
body{margin:0;background:var(--creme);color:var(--encre);font-family:var(--sans);font-size:16px;line-height:1.5;overflow-wrap:break-word;-webkit-font-smoothing:antialiased}
body:has(.page.plein){--marge:var(--bord)}
[hidden]{display:none!important}
h1,h2,h3,.titre-bloc,.etape-form > legend{font-family:var(--titre);font-weight:600;letter-spacing:-.02em;line-height:1.2}
a{color:var(--accent);text-decoration:none;text-underline-offset:.2em}
a:hover{text-decoration:underline}
p a,.bloc-pied a,.champ-aide a,.aide a{text-decoration:underline}
.mono,code{font-family:var(--mono);font-size:14px}
.micro{font-size:15px;color:var(--encre-3)}
.sr{position:absolute;left:-9999px}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:3px}
.evitement{position:absolute;left:-9999px;top:0;z-index:20;background:var(--papier);padding:12px 16px;border-radius:0 0 8px 0}
.evitement:focus{left:0}

/* En-tête : un bandeau noir sur toute la largeur */
.haut{background:var(--noir);color:var(--creme);position:sticky;top:0;z-index:5}
.haut .r1{display:flex;align-items:center;gap:24px;padding-inline:var(--marge);min-height:72px}
.logo{display:flex;align-items:center;gap:13px;font-size:23px;color:var(--creme);min-width:0}
.logo:hover{text-decoration:none}
.logo .mot{flex:none;position:relative}
.logo .mot svg{display:block;width:auto;height:42px;margin-top:11px}
.logo .chip{display:inline-flex;flex:none}
/* Le logo déposé par un établissement est souvent dessiné pour un fond clair. */
.logo .chip:has(img){margin-left:0;padding:4px;background:var(--papier);border-radius:8px}
.logo .chip img{width:30px;height:30px;object-fit:contain}
.logo .marque-nom{font-family:var(--titre);font-weight:600;letter-spacing:-.02em}
.logo .et{font-family:var(--mono);font-size:14px;color:var(--doux-nuit);border-left:1.5px solid #f5f0e13d;padding-left:14px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rech{flex:1 0 200px;max-width:420px;position:relative;margin:0}
.rech input{width:100%;padding:9px 14px 9px 40px;border:1.5px solid #f5f0e166;border-radius:9px;background:var(--carbone);color:var(--creme)}
.rech input::placeholder{color:var(--creme);opacity:.78}
.rech input:focus{background:var(--papier);color:var(--encre);border-color:var(--papier);box-shadow:0 0 0 3px var(--signal)}
.rech input:focus::placeholder{color:var(--encre-3);opacity:1}
.rech svg{position:absolute;left:14px;top:50%;transform:translateY(-50%);width:17px;height:17px;color:var(--creme);opacity:.85;pointer-events:none}
.rech input:focus + svg{color:var(--encre-3);opacity:1}
.haut .droite{margin-left:auto;display:flex;align-items:center;gap:18px;flex:none}
.haut .qui{text-align:right;line-height:1.3;color:var(--creme)}
.haut .qui b{display:block;font-size:16px;font-weight:600}
.haut .qui span{font-size:14px;color:var(--doux-nuit)}
.haut .sortie,.haut .aide-lien{color:var(--creme)}
.haut .sortie:hover,.haut .aide-lien:hover{color:var(--signal)}
.haut :focus-visible,.phare :focus-visible,.detenteur :focus-visible,.barre-choix :focus-visible{outline-color:var(--signal)}
.haut .r2{display:flex;gap:clamp(16px,2vw,34px);padding-inline:var(--marge);overflow-x:auto;overflow-y:hidden}
.haut .r2 a{display:flex;align-items:center;gap:8px;padding:9px 0 10px;font-weight:500;color:var(--creme);border-bottom:3px solid transparent;white-space:nowrap}
.haut .r2 a:hover{border-bottom-color:#f5f0e166;text-decoration:none}
.haut .r2 a.actif{border-bottom-color:var(--signal);font-weight:600}
.haut .r2 a:focus-visible{outline-offset:-3px}
.haut .r2 .n{font:600 14px/1.5 var(--mono);color:var(--signal)}
.sous-nav{display:flex;flex-wrap:wrap;gap:0 24px;padding-inline:var(--marge);background:var(--papier);border-bottom:1.5px solid var(--trait)}
.sous-nav a{padding:11px 0 9px;font-weight:500;color:var(--encre-2);border-bottom:3px solid transparent;white-space:nowrap}
.sous-nav a:hover{color:var(--encre);border-bottom-color:var(--filet);text-decoration:none}
.sous-nav a.actif{color:var(--encre);border-bottom-color:var(--accent);font-weight:600}
.sous-nav .n{font:600 14px/1.5 var(--mono);color:var(--attente);margin-left:7px}

/* Page */
.page{padding:34px var(--marge) 72px}
.page-tete{display:flex;align-items:flex-start;gap:20px;margin-bottom:28px;padding-bottom:22px;flex-wrap:wrap;background:var(--tirets) 0 100%/100% 3px no-repeat}
.page-tete h1{font-size:clamp(30px,2.5vw,42px);line-height:1.1;margin:0 0 5px}
.page-tete .sous{font-size:17px;color:var(--encre-2);max-width:76ch}
.page-tete .sous b{font-weight:600;color:var(--encre);font-feature-settings:"tnum" 1}
.page-tete .sous .tag{margin-left:8px}
.page-tete .a{margin-left:auto;display:flex;gap:10px;flex-wrap:wrap}
.page-tete .a form{display:inline}
section{margin-bottom:24px}
section > h2,.titre-bloc{font-size:24px;margin:30px 0 14px}
.deux-col > section > h2{margin-top:0}

/* Boutons : des touches, qui s'enfoncent au clic */
.btn{--tranche:var(--graphite);display:inline-flex;align-items:center;justify-content:center;gap:8px;font:600 16px/1.2 var(--sans);padding:9px 18px;min-height:44px;margin-bottom:4px;border:1.5px solid var(--graphite);border-radius:9px;background:var(--papier);color:var(--encre);box-shadow:0 4px 0 var(--tranche);cursor:pointer;text-decoration:none;text-align:center;transition:transform .09s,box-shadow .09s}
.btn:hover{transform:translateY(1px);box-shadow:0 3px 0 var(--tranche);text-decoration:none}
.btn:active{transform:translateY(4px);box-shadow:0 0 0 var(--tranche)}
.btn svg{width:18px;height:18px;flex:none}
.btn-primary,.phare .btn,.barre-choix .btn{--tranche:var(--signal-chant);background:var(--signal);border-color:var(--signal);color:var(--noir)}
.btn-danger{--tranche:var(--anomalie);color:var(--anomalie);border-color:var(--anomalie)}
.btn-petit{font-size:15px;min-height:36px;padding:5px 14px;margin-bottom:3px;box-shadow:0 3px 0 var(--tranche)}
.btn-petit:hover{box-shadow:0 2px 0 var(--tranche)}
.btn-petit:active{transform:translateY(3px);box-shadow:0 0 0 var(--tranche)}
.btn-grand{padding:12px 26px;min-height:52px;font-size:17px}
.btn:disabled{opacity:.45;cursor:not-allowed;transform:none;box-shadow:0 4px 0 var(--tranche)}

/* Blocs */
.bloc,.carte{background:var(--papier);border:1.5px solid var(--trait);border-radius:var(--r-l);margin-bottom:22px}
.bloc{overflow:hidden}
.carte{padding:22px 24px}
.carte > h2,.carte > div > h2{font-size:21px;margin:0 0 8px}
.bloc-tete{display:flex;align-items:center;gap:10px;padding:15px 20px;border-bottom:1.5px solid var(--trait);flex-wrap:wrap}
.bloc-tete h2{font-size:20px;margin:0}
.bloc-tete .c{font:500 15px var(--mono);color:var(--encre-3)}
.bloc-tete .d{margin-left:auto;display:flex;align-items:center;gap:10px}
.bloc-pied{padding:13px 20px;border-top:1px solid var(--filet);color:var(--encre-2);background:var(--papier-2)}
.bloc-tete + .bloc-pied{border-top:0;border-bottom:1px solid var(--filet)}
.colonnes{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(0,1fr);gap:24px;align-items:start}
.deux-col{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:24px;align-items:start}

/* Tableaux */
table{width:100%;border-collapse:collapse;background:var(--papier)}
section > table,.groupe-agent > table,.page > table{border:1.5px solid var(--trait);border-radius:var(--r-l);border-collapse:separate;border-spacing:0;overflow:hidden}
caption{position:absolute;left:-9999px}
thead th{text-align:left;padding:10px 16px;font:600 14px/1.4 var(--mono);color:var(--encre-2);background:var(--sable);border-bottom:1px solid var(--filet);white-space:nowrap}
tbody td{padding:13px 16px;border-bottom:1px solid var(--filet);vertical-align:middle}
tbody tr:last-child td{border-bottom:0}
tbody tr:hover{background:var(--papier-2)}
td.num{font-family:var(--mono);font-size:14px;color:var(--encre-2)}
td.num,th.num{width:1%;white-space:nowrap}
td.acts{width:1%;white-space:nowrap;text-align:right}
td.acts form{display:inline}
td.brut{overflow-wrap:anywhere}
td .sous{display:block;font-size:15px;color:var(--encre-3);margin-top:1px}
td .puce,td .tag{margin-block:3px}
.nom{font-weight:600;white-space:nowrap}
.matricule,.mat{font-family:var(--mono);font-size:14px;color:var(--encre-3);white-space:nowrap}
.mat{margin-left:7px}
.rien{color:var(--encre-3)}

/* États : toujours un mot, une marque carrée, jamais la couleur de l'établissement */
.tag{display:inline-flex;align-items:center;gap:8px;font-size:15px;font-weight:600;line-height:1.35;padding:3px 10px;border:1.5px solid var(--c,var(--encre-3));border-radius:6px;background:var(--bg,var(--sable));color:var(--c,var(--encre-2))}
.tag::before{content:"";width:8px;height:8px;flex:none;background:currentColor}
.t-demandee,.t-ouverte,.t-attente,.e-reparation,.r-materiel{--c:var(--attente);--bg:var(--attente-fond)}
.t-validee,.e-attribue,.r-referent{--c:var(--encre)}
.t-executee,.t-remise,.t-resolue,.e-stock,.r-controleur{--c:var(--fait);--bg:var(--fait-fond)}
.t-revoquee,.t-refusee,.t-annulee,.e-sorti{--c:var(--clos)}
.r-admin{--c:#5a3c86}
.puce{display:inline-block;font-size:15px;font-weight:600;line-height:1.35;border-radius:6px;padding:3px 10px;border:1.5px solid currentColor}
.p-attente{color:var(--attente);background:var(--attente-fond)}
.p-fait{color:var(--fait);background:var(--fait-fond)}
.p-neutre{color:var(--encre-2);background:var(--sable)}
.p-anomalie,.p-fermeture{color:var(--anomalie);background:var(--anomalie-fond)}
.assigne{display:inline-flex;align-items:center;gap:5px;color:var(--encre-2)}
.assigne b{font-weight:600}

/* Indicateurs : quelques chiffres, puis les tableaux qui les expliquent */
.chiffres{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;margin-bottom:24px}
.chiffre{background:var(--papier);border:1.5px solid var(--trait);border-radius:var(--r-m);padding:15px 18px}
.chiffre .t{color:var(--encre-2);font-weight:600}
.chiffre .v{font:600 34px/1.15 var(--titre);letter-spacing:-.02em;margin:4px 0 2px;font-feature-settings:"tnum" 1}
.chiffre .d{font-size:15px;color:var(--encre-3)}
.chiffre.alerte{border-color:var(--anomalie);background:var(--anomalie-fond)}
.chiffre.alerte .v{color:var(--anomalie)}
.inactivite{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:60;width:min(560px,calc(100vw - 32px));margin:0;font-weight:600}
.inactivite[hidden]{display:none}
.identite{margin:22px 0 0;color:var(--encre-2)}
.avancement{display:block;width:100%;height:14px;margin:14px 0 4px;appearance:none;border:1.5px solid var(--trait);background:var(--papier)}
.avancement::-webkit-progress-bar{background:var(--papier)}
.avancement::-webkit-progress-value{background:var(--accent)}
.avancement::-moz-progress-bar{background:var(--accent)}
.jauge{display:block;height:5px;margin-top:5px;background:var(--filet)}
.jauge i{display:block;height:100%;background:var(--accent)}
.jauge.basse i{background:var(--anomalie)}
a.chiffre{display:block;color:inherit;text-decoration:none}
a.chiffre:hover{background:var(--sable);text-decoration:none}
a.chiffre[aria-current]{background:var(--sable);box-shadow:inset 0 -6px 0 var(--accent)}

/* Rapprochement */
td.acts.rapp{white-space:normal;width:auto;min-width:280px}
td.acts.rapp .revue-actions{flex-wrap:wrap;justify-content:flex-start}
td.acts.rapp .ligne-motif input{width:150px}
details.bloc > summary{list-style:none;cursor:pointer}
details.bloc:not([open]) > summary{border-bottom:0}
details.bloc > summary::-webkit-details-marker{display:none}
details.bloc > summary h2::before{content:"▸ ";color:var(--encre-3)}
details.bloc[open] > summary h2::before{content:"▾ "}

/* Bibliothèque de logiciels */
.biblio-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:1px;background:var(--papier)}
.biblio-item{box-shadow:0 0 0 1px var(--filet);display:flex;align-items:center;gap:10px;margin:0;padding:12px 14px;background:var(--papier);cursor:pointer}
.biblio-item:hover{background:var(--papier-2)}
.biblio-item.deja{cursor:default;color:var(--encre-3)}
.biblio-item input{margin:0;width:18px;height:18px;min-height:0;flex:none}
.biblio-item .puce{flex:none}
.biblio-item .ico{width:30px;height:30px}
.biblio-item .n{font-weight:600;line-height:1.25}
.biblio-item .n .e{display:block;font-size:15px;font-weight:400;color:var(--encre-3)}
.biblio-item:has(input:checked){background:var(--sable)}

/* Sélection au catalogue */
.barre-choix{position:sticky;bottom:14px;display:flex;align-items:center;gap:16px;flex-wrap:wrap;justify-content:space-between;padding:14px 16px 12px 22px;margin-top:22px;background:var(--noir);color:var(--creme);border-radius:var(--r-l)}
html:has(.barre-choix){scroll-padding-bottom:170px}
.barre-choix span{min-width:0}
.barre-choix .indice{color:var(--doux-nuit)}
.lignes-app{display:grid;gap:12px;margin-bottom:14px}
.ligne-app{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:12px;align-items:center;padding:14px 16px;border:1.5px solid var(--trait);border-radius:var(--r-m);background:var(--papier)}
.ligne-app .qui{display:flex;align-items:center;gap:10px;font-weight:600}
.ligne-app .qui .ico{width:30px;height:30px}
.ligne-app input{margin:0}

.revue-actions{display:flex;gap:8px;align-items:center;justify-content:flex-end}
.decision-prise{white-space:nowrap}
.revue-actions input{width:180px;min-height:36px;padding:4px 10px}

/* Bandeaux */
.bandeau{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 18px;border-radius:var(--r-m);border:1.5px solid var(--trait);background:var(--papier);margin-bottom:22px}
.bandeau > div,.bandeau > span{min-width:0;flex:1 1 240px}
.bandeau > .r{flex:none}
.bandeau svg{width:20px;height:20px;flex:none}
.bandeau .t{font-weight:600}
.bandeau .d{color:var(--encre-2)}
.bandeau .r{margin-left:auto;font-weight:600}
.b-ok{border-color:var(--fait);background:var(--fait-fond)}
.b-ok svg,.b-ok .t{color:var(--fait)}
.b-warn{border-color:var(--attente);background:var(--attente-fond)}
.b-warn svg,.b-warn .t{color:var(--attente)}
.b-err{border-color:var(--anomalie);background:var(--anomalie-fond)}
.b-err svg,.b-err .t{color:var(--anomalie)}

/* Listes de travail */
.vigilance{list-style:none;margin:0;padding:0}
.vigilance li{display:flex;gap:16px;align-items:flex-start;padding:14px 20px;border-bottom:1px solid var(--filet)}
.vigilance li:last-child{border-bottom:0}
.vigilance .ic{min-width:32px;flex:none;font:600 24px/1.1 var(--titre);color:var(--encre)}
.vigilance .ic.ok{color:var(--encre-3)}
.vigilance p{margin:0;color:var(--encre-2)}
.vigilance a{display:inline-block;margin-top:3px;font-weight:600;text-decoration:underline}
.ecritures{list-style:none;margin:0;padding:0}
.ecritures li{display:flex;flex-wrap:wrap;gap:2px 12px;align-items:baseline;padding:11px 20px;border-bottom:1px solid var(--filet)}
.ecritures li:last-child{border-bottom:0}
.ecritures .h{font-family:var(--mono);font-size:14px;color:var(--encre-3);white-space:nowrap}
.ecritures .a{color:var(--encre-2)}
.ecritures .a b{font-weight:600;color:var(--encre)}

/* Onglets et filtres */
.onglets,.cat-tabs{display:flex;gap:0 24px;margin-bottom:20px;flex-wrap:wrap;border-bottom:1.5px solid var(--trait)}
.onglets a,.cat-tabs a{display:inline-flex;align-items:center;gap:8px;padding:9px 0 8px;font-weight:500;color:var(--encre-2);border-bottom:3px solid transparent;margin-bottom:-1.5px}
.onglets a:hover,.cat-tabs a:hover{color:var(--encre);border-bottom-color:var(--filet);text-decoration:none}
.onglets a.actif,.cat-tabs a.actif{color:var(--encre);border-bottom-color:var(--accent);font-weight:600}
.onglets a .c,.cat-compte{font:600 14px/1.5 var(--mono);color:var(--encre-3)}
.filtres{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin-bottom:18px}
.filtres > div{min-width:170px}
.filtres label{margin:0 0 4px}

/* Formulaires */
label{display:block;font-weight:600;margin:18px 0 6px;color:var(--encre)}
label:first-child,input[type=hidden] + label{margin-top:0}
label .opt{font-weight:400;color:var(--encre-3)}
input,select,textarea{width:100%;font:inherit;padding:9px 13px;min-height:44px;color:var(--encre);background:#fffdf7;border:1.5px solid var(--trait);border-radius:var(--r-s)}
input[type=file]{padding:6px 9px}
input[type=date]{height:44px}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--signal)}
input[type=radio],input[type=checkbox]{accent-color:var(--accent)}
input[type=radio]:focus,input[type=checkbox]:focus{box-shadow:none}
input[type=radio]:focus-visible,input[type=checkbox]:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
input[readonly]{background:var(--sable);color:var(--encre-2)}
textarea{min-height:92px;resize:vertical}
.champ-aide{font-size:15px;color:var(--encre-3);margin-top:5px}
.grille2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px 18px;margin-top:16px}
.grille2:first-child{margin-top:0}
.radios{display:flex;gap:10px;flex-wrap:wrap}
.radio{display:inline-flex;align-items:center;gap:10px;margin:0;font-weight:600;cursor:pointer;border:1.5px solid var(--trait);border-radius:var(--r-m);padding:11px 16px;background:var(--papier)}
.radio:has(input:checked){background:var(--sable);box-shadow:inset 6px 0 0 var(--accent)}
.radio:has(input:focus-visible){outline:3px solid var(--accent);outline-offset:3px}
.radio input{width:18px;height:18px;min-height:0;margin:0;flex:none}
form .actions{margin-top:20px;display:flex;gap:12px;flex-wrap:wrap}
.actions-ligne{display:flex;gap:12px;flex-wrap:wrap;margin:0 0 18px;align-items:center}
.actions-ligne form{display:inline}

/* Fiche */
.paires{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));overflow:hidden}
.paires .item{margin-bottom:-1px;padding:13px 20px 14px;border-bottom:1px solid var(--filet)}
.paires .item .micro{display:block;margin-bottom:2px;font:500 14px/1.5 var(--mono)}
.paires .item .val{font-weight:600}
.paires .item .val .sous{display:block;font-size:15px;font-weight:400;color:var(--encre-2)}
.piece{display:flex;align-items:center;gap:14px;padding:14px 20px;border-bottom:1px solid var(--filet);flex-wrap:wrap}
.piece:last-child{border-bottom:0}
.piece .ic{color:var(--encre-2);display:grid;place-items:center;flex:none}
.piece .ic svg{width:21px;height:21px}
.piece .f{font-weight:600}
.piece .m{font-size:14px;color:var(--encre-3)}
.piece .d{margin-left:auto;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.depot{display:flex;align-items:center;gap:11px;padding:13px 16px;border-top:1.5px dashed var(--trait);color:var(--encre-3)}
.depot svg{width:17px;height:17px;flex:none}
code.hash{color:var(--encre-2);background:var(--sable);padding:2px 6px;border-radius:4px}

/* Chaîne des écritures */
.fil{list-style:none;margin:0;padding:10px 0;position:relative}
.fil::before{content:"";position:absolute;left:27px;top:22px;bottom:22px;width:1.5px;background:var(--trait)}
.fil li{position:relative;padding:9px 20px 9px 48px}
.fil li::after{content:"";position:absolute;left:22px;top:16px;width:11px;height:11px;background:var(--papier);border:3px solid var(--graphite)}
.fil .e b{font-weight:600}
.fil .q{font:400 14px var(--mono);color:var(--encre-3);margin-left:8px}
.fil .emp{display:block;font-family:var(--mono);font-size:14px;color:var(--encre-3);margin-top:2px}
.histo{margin:0;padding:0;list-style:none}
.histo li{display:grid;grid-template-columns:170px 1fr;gap:12px;padding:8px 0;border-bottom:1px solid var(--filet)}
.histo li:last-child{border-bottom:0}
.histo .q{font-family:var(--mono);font-size:14px;color:var(--encre-3)}

/* Applications */
.cat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:14px}
.srv{display:flex;flex-direction:column;background:var(--papier);border:1.5px solid var(--trait);border-radius:var(--r-l);padding:18px}
.ico{width:44px;height:44px;border-radius:8px;background:var(--sable);display:grid;place-items:center;overflow:hidden;flex:none}
.ico img{width:100%;height:100%;object-fit:contain}
.ico .ph{font-family:var(--mono);font-weight:700;font-size:14px;color:hsl(var(--t,210) 58% 26%);background:hsl(var(--t,210) 40% 88%);width:100%;height:100%;display:grid;place-items:center}
.ico svg{width:22px;height:22px;color:var(--encre)}
.ico.petit{width:34px;height:34px}
.srv .ico{margin-bottom:12px}
.srv .n{font-weight:600;font-size:17px;line-height:1.3;margin-bottom:3px}
.srv .c{font-size:15px;color:var(--encre-3);margin-bottom:10px}
.srv .b{margin-top:auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
/* Catalogue : la carte entière se coche */
.srv-choix{position:relative;cursor:pointer;margin:0;font-weight:400}
.srv-choix:hover{background:var(--papier-2)}
.srv-choix input{position:absolute;top:16px;right:16px;width:22px;height:22px;min-height:0;padding:0;margin:0}
.srv-choix .n,.srv-choix .c,.srv-choix .etat{display:block}
.srv-choix .etat{margin-top:auto;padding-top:8px;font-weight:600;color:var(--encre-3)}
.srv-choix .etat .oui{display:none}
.srv-choix:has(input:checked){background:var(--sable);box-shadow:inset 0 -6px 0 var(--accent)}
.srv-choix:has(input:checked) .etat{color:var(--encre)}
.srv-choix:has(input:checked) .etat .oui{display:inline}
.srv-choix:has(input:checked) .etat .non{display:none}
.srv-choix:has(input:focus-visible){outline:3px solid var(--accent);outline-offset:3px}
.recherche-catalogue{max-width:520px;margin:0 0 16px}
.aucun-resultat{margin-top:6px}
/* Sélecteur d'UF : une liste à cocher filtrable, pas un Ctrl+clic */
.liste-ufs{max-height:236px;overflow:auto;border:1.5px solid var(--trait);border-radius:var(--r-m);background:var(--papier);margin-top:8px}
.liste-ufs label{display:flex;align-items:center;gap:10px;margin:0;padding:10px 14px;font-weight:400;border-bottom:1px solid var(--filet);cursor:pointer}
.liste-ufs label:last-child{border-bottom:0}
.liste-ufs label:hover{background:var(--papier-2)}
.liste-ufs input{width:18px;height:18px;min-height:0;padding:0;margin:0;flex:none}
.liste-ufs label:has(input:checked){background:var(--sable)}
.liste-ufs .code{font-family:var(--mono);font-size:14px;color:var(--encre-2);min-width:44px}
details.facultatif{margin-top:18px;border:1.5px solid var(--trait);border-radius:var(--r-m);background:var(--papier-2)}
details.facultatif > summary{cursor:pointer;padding:13px 16px;font-weight:600}
details.facultatif > div,details.facultatif > form{padding:0 16px 16px}
.profil-autre{margin-top:8px}

/* Mise en route */
.etapes{list-style:none;margin:0;padding:0}
.etapes li{display:flex;gap:12px;align-items:center;padding:14px 20px;border-bottom:1px solid var(--filet)}
.etapes li:last-child{border-bottom:0}
.etapes .t{font-weight:600}
.etapes .d{font-size:15px;color:var(--encre-3)}
.etapes a.btn{margin-left:auto;flex:none}

/* Aide */
.aide-roles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:20px}
.aide-roles .pour{color:var(--encre-3);margin:0 0 12px}
.aide-roles ol{margin:0;padding-left:20px}
.aide-roles li{margin:0 0 9px}
.aide-roles .carte.moi{box-shadow:inset 0 6px 0 var(--accent)}
.srv-tete{display:flex;align-items:center;gap:14px;margin-bottom:18px}
.srv-tete h2{font-size:21px;margin:0}
.srv-tete .c{color:var(--encre-3);margin-top:2px}
.aide{color:var(--encre-2);margin:0 0 18px;max-width:72ch}
.vide{border:1.5px dashed var(--trait);border-radius:var(--r-l);padding:26px 24px;color:var(--encre-2)}
.bloc > .vide{margin:18px}
.barres{display:flex;flex-direction:column;gap:10px}
.bl{display:grid;grid-template-columns:minmax(0,240px) minmax(60px,1fr) 30px;align-items:center;gap:12px}
.bl-l{color:var(--encre-2);line-height:1.3}
.bl-t{height:12px;background:var(--sable);overflow:hidden}
.bl-f{height:100%;background:var(--graphite);min-width:3px}
.bl-n{font-family:var(--mono);font-size:15px;text-align:right}
.groupe-agent{margin-bottom:26px}
.groupe-agent .entete-a{display:flex;align-items:baseline;gap:12px;margin:0 0 10px}
.groupe-agent .entete-a h3{font-size:20px;margin:0}

/* Boîte de traitement : la file à gauche, le dossier à droite, sans changer de page */
body:has(.page.plein){display:flex;flex-direction:column;height:100vh}
.page.plein{width:100%;padding:0;flex:1;min-height:0}
.boite{display:grid;grid-template-columns:minmax(0,420px) minmax(0,1fr);height:100%}
.boite > section{margin:0}
.file{border-right:1.5px solid var(--trait);background:var(--papier);display:flex;flex-direction:column;min-height:0}
.file-tete{display:flex;align-items:baseline;gap:10px;padding:18px 20px 8px}
.file-tete h2{font-size:24px;margin:0}
.file-tete .c,.file-tete .tri{font-size:15px;color:var(--encre-3)}
.file-tete .tri{margin-left:auto}
.file-filtres{display:flex;flex-wrap:wrap;gap:0 20px;padding:0 20px;border-bottom:1.5px solid var(--trait)}
.file-filtres a{font-weight:500;padding:8px 0 7px;color:var(--encre-2);border-bottom:3px solid transparent;margin-bottom:-1.5px}
.file-filtres a:hover{color:var(--encre);border-bottom-color:var(--filet);text-decoration:none}
.file-filtres a.actif{color:var(--encre);border-bottom-color:var(--accent);font-weight:600}
.file-corps{overflow:auto;min-height:0}
.file-item{display:block;padding:14px 20px 14px 14px;border-bottom:1px solid var(--filet);color:inherit;border-left:6px solid transparent}
.file-item:hover{background:var(--papier-2);text-decoration:none}
.file-item.sel{background:var(--sable);border-left-color:var(--signal)}
.file-item:focus-visible{outline-offset:-3px}
.file-item .l1{display:flex;align-items:baseline;gap:8px}
.file-item .qui{font-weight:600;font-size:17px}
.file-item .no,.file-item .age{margin-left:auto;font-family:var(--mono);font-size:14px;color:var(--encre-3);white-space:nowrap}
.file-item .l2{color:var(--encre-2);margin-top:1px}
.file-item .l3{display:flex;align-items:center;gap:9px;margin-top:8px;flex-wrap:wrap}
.file-item .a-qui{color:var(--encre-3)}

/* Une action qui doit être motivée porte son champ avec elle */
.ligne-motif{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.ligne-motif input{width:auto;flex:1 1 200px;margin:0}
.ligne-motif.serree{flex-wrap:nowrap;gap:14px}
.ligne-motif.serree select{width:auto;flex:0 1 230px;min-width:150px}
.ligne-motif.serree .coche{margin:0;white-space:nowrap}
.ligne-motif.serree .coche input{flex:none}
.assignation{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.assignation select{width:auto;max-width:230px;margin:0}
.retour-file{display:none}
.dossier{overflow:auto;min-height:0;padding:30px clamp(20px,2.6vw,48px) 56px}
.dossier > *{max-width:1100px}
.dossier .page-tete h1{font-size:clamp(26px,2.1vw,34px)}
.dossier .bloc:last-child{margin-bottom:0}
.boite-vide{grid-column:1 / -1;color:var(--encre-2);padding:34px var(--marge)}
.boite-vide .t{font:600 24px/1.2 var(--titre);color:var(--encre);margin:0 0 6px}

/* Le cadre à quatre angles : une seule fois par écran, autour de ce qui compte */
.phare,.decision,.boite-connexion{position:relative}
.phare::before,.decision::before,.boite-connexion::before{content:"";position:absolute;inset:0;border:3px solid var(--coin,var(--creme));border-radius:22px;pointer-events:none;--k:46px;--m:linear-gradient(#000 0 0);
  -webkit-mask:var(--m) 0 0/var(--k) var(--k) no-repeat,var(--m) 100% 0/var(--k) var(--k) no-repeat,var(--m) 0 100%/var(--k) var(--k) no-repeat,var(--m) 100% 100%/var(--k) var(--k) no-repeat;
  mask:var(--m) 0 0/var(--k) var(--k) no-repeat,var(--m) 100% 0/var(--k) var(--k) no-repeat,var(--m) 0 100%/var(--k) var(--k) no-repeat,var(--m) 100% 100%/var(--k) var(--k) no-repeat}

/* Accueil : une question, quatre réponses */
.page:has(.phare){padding-top:0}
.page:has(.phare) .page-tete{margin:0 calc(-1*var(--marge));padding:30px var(--marge) 20px;background:var(--noir);color:var(--creme)}
.page:has(.phare) .page-tete h1{font-size:clamp(34px,3.5vw,58px)}
.page:has(.phare) .page-tete .sous,.page:has(.phare) .page-tete .sous b{color:#dcd7c8}
.phare{background:var(--noir);color:var(--creme);margin:0 calc(-1*var(--marge)) 38px;padding:26px calc(var(--marge) + clamp(16px,2.2vw,36px)) clamp(48px,4vw,62px)}
.phare::before{inset:0 var(--marge) clamp(20px,2vw,30px)}
.phare h2{font-size:clamp(24px,2vw,32px);margin:0;color:var(--signal)}
.phare > p,.phare .dit p{color:#dcd7c8;margin:6px 0 0;max-width:62ch}
.phare-ligne{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:18px 28px}
.phare-ligne .dit{flex:1 1 320px;min-width:0}
.besoins{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,225px),1fr));gap:18px;margin-top:20px}
.besoin{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 16px;align-content:start;background:var(--creme);color:var(--encre);border-radius:var(--r-m);padding:18px 20px;box-shadow:0 6px 0 #8f8a7b;transition:transform .1s,box-shadow .1s}
.besoin:hover{background:var(--papier);transform:translateY(2px);box-shadow:0 4px 0 var(--signal);text-decoration:none}
.besoin:active{transform:translateY(6px);box-shadow:0 0 0 #8f8a7b}
.besoin svg{order:2;grid-row:1 / 3;grid-column:2;align-self:center;width:30px;height:30px;color:var(--accent)}
.besoin .t{grid-column:1;font:600 20px/1.2 var(--titre);letter-spacing:-.01em}
.besoin .d{grid-column:1;color:var(--encre-2)}

.phrase{margin-top:16px;max-width:980px}
.phrase label{color:#dcd7c8;font-weight:500;margin:0 0 8px}
.phrase-ligne{display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start}
.phrase-ligne input{flex:1 1 300px;width:auto;min-height:56px;font-size:18px;background:var(--papier);border-color:var(--papier)}
.phrase-ligne .btn{min-height:52px;padding-inline:28px}
.phare .identite{margin-top:30px;color:var(--doux-nuit)}
.phare .identite b,.phare .identite a{color:#fdfbf4}
.phare .identite a{text-decoration:underline}
.phare .ou{margin-top:22px;color:var(--doux-nuit)}
.phare .ou + .besoins{margin-top:10px}
.besoins.portes{grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));max-width:1280px}
.compris{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:0 0 22px;padding:0 0 18px;border-bottom:1.5px solid var(--trait)}
.compris .t{font:600 20px/1.25 var(--titre);letter-spacing:-.01em}
.compris .d{font-size:15px;color:var(--encre-3)}
.compris a{margin-left:auto;font-weight:600;text-decoration:underline}
.compris + .etape-form{border-top:0;padding-top:2px}
.reconnu{display:flex;align-items:center;gap:14px;margin-top:18px;padding:13px 16px;border:1.5px solid var(--fait);border-radius:var(--r-m);background:var(--fait-fond)}
.reconnu svg{width:24px;height:24px;flex:none;color:var(--fait)}
.reconnu a{margin-left:auto;font-weight:600;text-decoration:underline;white-space:nowrap}
.reconnu:has(a){flex-wrap:wrap}
.reconnu:has(a) > div{flex:1 1 200px;min-width:0}
.compris + .reconnu{margin:0 0 24px}
.phare .reconnu{color:var(--encre);margin:0 0 24px}
.reconnu .t{font-weight:600}
.reconnu .d{font-size:15px;color:var(--encre-2)}
.coche{display:flex;align-items:center;gap:10px;font-weight:500;margin:12px 0 0;cursor:pointer}
.coche input{width:20px;height:20px;min-height:0;margin:0;flex:none}

/* Intervention : où aller, en premier et en grand */
.aller{background:var(--noir);color:var(--creme);border-radius:var(--r-l);padding:22px 26px;margin-bottom:24px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:18px 30px}
.aller .libelle{font-family:var(--mono);font-size:14px;color:var(--doux-nuit)}
.aller .grand{font:600 22px/1.3 var(--titre);letter-spacing:-.01em}
.aller .ou-aller{grid-column:1 / -1}
.aller .ou-aller .grand{font-size:clamp(22px,2vw,30px)}
.aller .dit{color:#dcd7c8;margin-top:3px}
.aller a{color:var(--signal)}
.aller :focus-visible{outline-color:var(--signal)}
.citation{margin:0 0 22px;font-size:19px;line-height:1.5;white-space:pre-wrap;padding:2px 0 2px 18px;border-left:6px solid var(--graphite)}
.messages{list-style:none;margin:0;padding:0}
.messages li{padding:13px 20px;border-bottom:1px solid var(--filet)}
.messages li.interne{background:var(--attente-fond)}
.messages .q{font-size:15px;color:var(--encre-3)}
.messages .x{white-space:pre-wrap;margin-top:2px}
.constats{margin:0;padding:12px 20px 14px 38px;border-bottom:1px solid var(--filet);color:var(--attente);font-weight:600}
code.copier{user-select:all;background:var(--sable);padding:2px 8px;border-radius:5px}
.p-danger{color:#fff;background:var(--anomalie);border-color:var(--anomalie)}

/* Listes de lecture : une ligne, un titre, un état */
.liste{list-style:none;margin:0 0 22px;padding:0;background:var(--papier);border:1.5px solid var(--trait);border-radius:var(--r-l);overflow:hidden}
.liste > li{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:15px 20px;border-top:1px solid var(--filet)}
.liste > li:first-child{border-top:0}
.liste .corps{flex:1 1 220px;min-width:0}
.liste .t{font-weight:600;font-size:17px;line-height:1.35}
.liste .t a{color:inherit}
.liste .m{color:var(--encre-2)}
.liste .fin{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.liste .fin time{font-family:var(--mono);font-size:14px;color:var(--encre-3)}
.entete-liste{display:flex;align-items:baseline;justify-content:space-between;gap:14px;flex-wrap:wrap;margin:34px 0 14px;padding-top:20px;background:var(--tirets) 0 0/100% 3px no-repeat}
.entete-liste .titre-bloc{margin:0}
.entete-liste a{font-weight:600;text-decoration:underline}
.avancee{display:flex;gap:4px;margin-top:9px;max-width:230px}
.avancee i{flex:1;height:6px;background:#d3ccb9}
.avancee i.fait{background:var(--graphite)}

/* Formulaire en étapes numérotées */
.etape-form{border:0;margin:0;padding:24px 0 26px;border-top:1.5px solid var(--trait);min-width:0}
.etape-form:first-of-type{border-top:0;padding-top:2px}
.etape-form > legend{float:left;width:100%;font-size:22px;margin:0 0 12px;padding:0}
.etape-form > legend + *{clear:both}
.formulaire{max-width:900px}

/* Dossier : la décision d'abord, le détail dessous */
.decision{padding:26px 28px 24px;margin-bottom:24px;--coin:var(--graphite)}
.decision.calme{padding:0;--coin:transparent}
.decision h2{font-size:23px;margin:0 0 4px}
.decision > p{margin:0 0 14px;color:var(--encre-2)}
.decision .gestes{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.decision .gestes form{display:inline-flex;gap:10px;flex-wrap:wrap}
.decision details{margin-top:14px}
.decision details > summary{cursor:pointer;font-weight:600;color:var(--accent);width:max-content;max-width:100%}
.decision details .champs{margin-bottom:0}
.decision details > form,.decision details > div{margin-top:10px}
.decision .champs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:0 16px;align-items:end;margin-bottom:14px}
.decision .champs label{margin-top:8px}
.decision .ligne-motif{max-width:700px}
.prise{display:flex;align-items:center;gap:10px;flex-wrap:wrap;color:var(--encre-2);margin-bottom:20px}

/* Matériel : qui le détient, et d'où il vient */
.detenteur{display:flex;flex-wrap:wrap;gap:18px 28px;align-items:center;justify-content:space-between;background:var(--noir);color:var(--creme);border-radius:var(--r-l);padding:24px 28px;margin-bottom:24px}
.detenteur .libelle{font-family:var(--mono);font-size:15px;color:var(--doux-nuit)}
.detenteur .grand{font:600 28px/1.25 var(--titre);letter-spacing:-.02em}
.detenteur .dates{color:#dcd7c8;margin-top:3px}
.frise{list-style:none;margin:0;padding:20px 20px 4px 26px}
.frise li{position:relative;padding:0 0 20px 28px;border-left:1.5px solid var(--trait)}
.frise li:last-child{border-left-color:transparent}
.frise li::before{content:"";position:absolute;left:-8px;top:5px;width:14px;height:14px;background:var(--papier);border:3px solid var(--graphite)}
.frise li.courant::before{background:var(--graphite)}
.frise .t{font-weight:600;font-size:17px}
.frise .m{color:var(--encre-2)}

/* Connexion : noire, en deux colonnes */
.connexion{min-height:100vh;display:grid;background:var(--noir);padding:clamp(16px,2.4vw,40px)}
.boite-connexion{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:40px clamp(32px,6vw,120px);align-items:center;padding:clamp(28px,5vw,96px)}
.boite-connexion::before{--k:72px;border-radius:26px}
.connexion .tete{color:var(--creme)}
.connexion .mk{display:block;margin-bottom:clamp(16px,2.2vw,44px)}
.connexion h1.mot{margin:0;font-size:inherit;line-height:1}
.connexion .mot svg{display:block;width:100%;max-width:820px;height:auto}
.connexion .mk img{display:block;max-width:100%;height:clamp(84px,9vw,200px);padding:14px;background:var(--papier);border-radius:14px}
.connexion .tete h1{font-size:clamp(46px,7.6vw,180px);line-height:1.15;letter-spacing:-.035em;margin:0 0 0 -.04em}
.connexion .tete p{font:500 clamp(16px,1.2vw,20px)/1.5 var(--mono);color:#dcd7c8;margin:clamp(8px,1.4vw,36px) 0 0;max-width:34ch}
.connexion .panneau{width:100%;max-width:640px;background:var(--creme);border-radius:14px;padding:clamp(24px,2.6vw,44px)}
.connexion .panneau .btn{width:100%;min-height:52px;font-size:18px;margin:26px 0 22px}
.connexion .mode{font-size:15px;color:var(--encre-3)}
.connexion .mode b{font:500 14px var(--mono);color:var(--encre-2)}

@media (max-width:1180px){
  .logo .et{display:none}
  .colonnes,.deux-col{grid-template-columns:minmax(0,1fr)}
  section > table,.groupe-agent > table,.page > table{display:block;overflow-x:auto}
  .bloc{overflow-x:auto}
}
@media (max-width:900px){
  .haut{position:static}
  .haut .r1{flex-wrap:wrap;padding-block:12px;gap:10px 14px}
  .haut .r2{gap:4px 20px;flex-wrap:wrap;overflow:visible}
  .rech{order:3;flex-basis:100%;max-width:none}
  .haut .droite{flex:1 1 auto;flex-wrap:wrap;justify-content:flex-end;gap:8px 16px}
  .page{padding-block:24px 48px}
  .logo .et{display:inline}
  .grille2{grid-template-columns:minmax(0,1fr)}
  .paires{grid-template-columns:1fr 1fr}
  .histo li{grid-template-columns:1fr;gap:2px}
  body:has(.page.plein){height:auto;display:block}
  .page.plein{padding:0}
  .boite{grid-template-columns:minmax(0,1fr);height:auto}
  .file{border-right:0;border-bottom:1.5px solid var(--trait)}
  .dossier{padding:22px 16px 44px}
  .boite:not(.ouvert) .dossier,.boite.ouvert .file{display:none}
  .retour-file{display:inline-block;margin-bottom:14px;font-weight:600}
  .boite-connexion{grid-template-columns:minmax(0,1fr);align-content:center;padding:30px 20px}
  .connexion .mot svg{max-width:280px}
  .connexion .panneau{max-width:none}
}
/* Téléphone : en-tête ramassé, le menu défile sur une ligne */
@media (max-width:640px){
  .haut .r1{gap:10px 18px;padding-block:10px 6px}
  .haut .r1:not(:has(.rech))::after{content:"";order:3;flex-basis:100%;height:0;margin-top:-10px}
  .haut .qui,.logo .et{display:none}
  .haut .droite{display:contents}
  .haut .droite .btn{order:1;margin-left:auto;min-height:40px;padding:7px 14px}
  .haut .droite a:not(.btn){order:4;padding:4px 0}
  .haut .r2{flex-wrap:nowrap;overflow-x:auto;gap:22px;scrollbar-width:none}
  .haut .r2 a{padding:7px 0 6px}
  .page-tete .a{margin-left:0}
  .phare{padding-inline:calc(var(--marge) + 14px)}
  .carte{padding:18px 16px}
  .srv-choix{padding:14px 52px 14px 16px;display:grid;grid-template-columns:44px minmax(0,1fr);gap:0 14px;align-items:center}
  .srv-choix .ico{margin:0;grid-row:1 / span 2}
  .srv-choix .c{margin:0}
  .srv-choix .etat{display:none}
  .ligne-app{grid-template-columns:minmax(0,1fr)}
  .etapes li{flex-wrap:wrap}
  .etapes a.btn{margin-left:0}
  .paires{grid-template-columns:1fr}
  .chiffres{grid-template-columns:1fr 1fr;gap:10px}
  .chiffre{padding:11px 14px}
  .chiffre .v{font-size:28px}
  .filtres > div{flex:1 1 100%}
  /* Une tournée se fait téléphone en main : chaque ligne devient une fiche, rien ne sort de l'écran. */
  table.pile,table.pile tbody{display:block}
  table.pile thead{display:none}
  table.pile td[data-l]::before{content:attr(data-l) " : ";color:var(--encre-3)}
  table.pile tr{display:block;position:relative;padding:12px 16px;border-bottom:1px solid var(--filet)}
  table.pile td{display:block;width:auto;padding:2px 0;border:0;white-space:normal}
  table.pile tr:has(.coche-ligne){padding-left:58px}
  table.pile .coche-ligne{position:absolute;left:16px;top:14px}
  table.pile .coche-ligne input{width:26px;height:26px}
  .bl{grid-template-columns:minmax(0,1.3fr) minmax(50px,1fr) 24px}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}

/* Le dossier de preuve finit souvent sur papier ou en PDF chez l'auditeur. */
.impr{display:none}
.empreinte-complete{display:none}
@media print{
  .haut,.sous-nav,.page-tete .a,.depot,.evitement,.onglets,.filtres,.bloc-pied a,.bloc-tete .d,.file,form,.btn,td.acts,.pas-impr,.decision::before,.phare::before{display:none}
  body,table,.page:has(.phare) .page-tete,.phare,.detenteur,.aller,.bloc,.carte,.bloc-pied,thead th{background:#fff;color:#111}
  body{font-size:11pt}
  .page{padding:0}
  .page-tete{border-bottom:1pt solid #111;padding-bottom:8pt}
  .detenteur .libelle,.detenteur .dates,.aller .libelle,.aller .dit,.phare h2{color:#333}
  .impr{display:block;border-bottom:1.5px solid #111;padding-bottom:8px;margin-bottom:16px}
  .impr .t{font-size:11pt;font-weight:600}
  .impr .d{font-size:10pt;color:#333;margin-top:2px}
  .bloc,.carte,.detenteur{break-inside:avoid;border:1px solid #999}
  .tag::before{border:1px solid #444}
  a{color:#111;text-decoration:none}
  .empreinte-courte{display:none}
  .empreinte-complete{display:inline!important;word-break:break-all}
  body:has(.page.plein){display:block;height:auto}
  .dossier{overflow:visible;padding:0}
  .boite{display:block;height:auto}
  .aide-roles{display:block}
  .aide-roles section{break-after:page;border:0}
}
`;
