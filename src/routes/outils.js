// Petits outils partagés par les modules de routes.

import multer from 'multer';

import { config } from '../config.js';
import { peut } from '../roles.js';

export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.tailleMaxPreuve, files: 1 } });
// Un chemin interne seulement : « //cible » serait une redirection ouverte.
export const cheminSur = (v, defaut) => (typeof v === 'string' && /^\/(?!\/)[\w\-/?=&.%~!*()+]*$/.test(v) ? v : defaut);
export const nombre = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : 0);

// null : aucune restriction.
export const perimetreRevue = (u) =>
  u.role === 'admin' || u.role === 'controleur' || u.referentApps === 'ALL'
    ? null
    : (Array.isArray(u.referentApps) ? u.referentApps.map(Number) : []);

// Sans droit de lecture du registre, un agent ne voit que son accès ou sa propre demande.
export const peutConsulter = (u, h) =>
  peut(u.role, 'habilitation:lire') || (Boolean(h.matricule) && h.matricule === u.matricule) || h.cree_par === u.login;

// Désigner un agent par son nom ou son matricule ; le nom n'est demandé que s'il est inconnu du registre.
export const champsAgent = ({ requis = true } = {}) => `
  <label for="matricule">Agent <span class="opt">(nom ou matricule)</span></label>
  <input id="matricule" name="matricule"${requis ? ' required' : ''} maxlength="40" autocomplete="off" list="agents-trouves" aria-describedby="qui-agent" placeholder="ex. Durand ou E12345">
  <datalist id="agents-trouves"></datalist>
  <div id="qui-agent" class="champ-aide" aria-live="polite">Tapez son nom, puis choisissez-le dans la liste.</div>
  <div class="grille2" id="agent-inconnu">
    <div><label for="nom">Nom</label><input id="nom" name="nom" maxlength="100"></div>
    <div><label for="prenom">Prénom</label><input id="prenom" name="prenom" maxlength="100"></div>
  </div>`;

export const scriptAgent = (req) => `<script nonce="${req.nonce}">(function(){
  var mat=document.getElementById('matricule'),qui=document.getElementById('qui-agent'),liste=document.getElementById('agents-trouves'),
      inconnu=document.getElementById('agent-inconnu');
  if(inconnu)inconnu.hidden=true;
  mat.addEventListener('input',function(){if(mat.value.length<2)return;
    fetch('/api/agents?q='+encodeURIComponent(mat.value)).then(function(r){return r.json();}).then(function(d){
      liste.innerHTML='';(d.agents||[]).forEach(function(x){var o=document.createElement('option');o.value=x.matricule;o.label=x.nom+' '+x.prenom+' ('+x.matricule+')';liste.appendChild(o);});}).catch(function(){});});
  mat.addEventListener('change',function(){
    if(!mat.value){qui.textContent='';if(inconnu)inconnu.hidden=true;return;}
    fetch('/api/agent?matricule='+encodeURIComponent(mat.value)).then(function(r){return r.json();}).then(function(d){
      var ok=d&&d.trouve;if(inconnu)inconnu.hidden=!!ok;
      qui.textContent=ok?('Agent : '+(d.prenom||'')+' '+d.nom):(inconnu?'Agent inconnu du registre : indiquez son nom et son prénom.':'Aucun agent trouvé : choisissez un nom dans la liste.');}).catch(function(){});});})();</script>`;
