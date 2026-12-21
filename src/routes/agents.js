// Recherche d'un agent et de ses accès.

import { exigerAuth, exigerDroit, peut } from '../roles.js';
import { materielsDeAgent, nomMateriel } from '../materiel.js';
import { rechercherAgents, libelleUfs } from '../habilitations.js';
import { echap, ICONES, page, tag, dateFr } from '../ui.js';

export function monter(app) {
  app.get('/recherche', exigerAuth, exigerDroit('habilitation:lire'), (req, res) => {
    const q = String(req.query.q ?? '').slice(0, 100);
    const voitMateriel = peut(req.session.utilisateur.role, 'materiel:lire');
    const materiel = (a) => {
      const tenus = voitMateriel ? materielsDeAgent(a.matricule) : [];
      return tenus.length
        ? `<p class="aide" style="margin:10px 0 0">Matériel : ${tenus.map((m) => `<a href="/materiel/${m.id}">${echap(nomMateriel(m))}</a> <span class="mat">${echap(m.inventaire)}</span>`).join(', ')}</p>` : '';
    };
    let resultats;
    if (q.trim()) {
      const agents = rechercherAgents(q);
      resultats = agents.length
        ? agents.map((a) => `<div class="groupe-agent">
              <div class="entete-a"><h3>${echap(a.nom)} ${echap(a.prenom)}</h3><span class="matricule micro">${echap(a.matricule)}</span></div>
              <table><caption>Accès déjà détenus par cet agent</caption><thead><tr><th scope="col">Application</th><th scope="col">Profil</th><th scope="col">UF</th><th scope="col">Statut</th><th scope="col">Demande</th><th scope="col">Réalisation</th><th scope="col">Preuves</th><th scope="col"></th></tr></thead>
              <tbody>${a.habilitations.map((h) => `<tr>
                <td>${echap(h.app_libelle)}</td><td>${echap(h.role)}</td>
                <td class="mono">${echap(libelleUfs(h) || '-')}</td>
                <td>${tag(h.statut)}</td><td class="num">${echap(dateFr(h.date_demande))}</td>
                <td class="num">${echap(dateFr(h.date_realisation))}</td>
                <td class="mono">${h.nb_preuves}</td>
                <td><a href="/habilitations/${h.id}">Ouvrir</a></td></tr>`).join('')
                || '<tr><td colspan="8" class="rien">Aucune habilitation.</td></tr>'}</tbody></table>${materiel(a)}
            </div>`).join('')
        : `<div class="vide">Aucun agent ne correspond à « ${echap(q)} ».</div>`;
    } else {
      resultats = '<div class="vide">Saisissez un matricule, un nom ou un prénom.</div>';
    }
    res.send(
      page(req, 'Rechercher un agent',
        `<form method="get" class="carte" style="display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap">
          <div style="flex:1;min-width:240px"><label for="q">Matricule, nom ou prénom</label>
            <input id="q" name="q" value="${echap(q)}" autofocus placeholder="ex. E12345 ou Durand"></div>
          <button class="btn btn-primary" type="submit">${ICONES.loupe}Rechercher</button>
        </form><section>${resultats}</section>`),
    );
  });
}
