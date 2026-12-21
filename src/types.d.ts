// Ce que Ryve ajoute aux objets d'Express, de la session et du serveur HTTP.

import 'express-session';

declare module 'express-session' {
  interface SessionData {
    csrf?: string;
    utilisateur?: any;
    poste?: string;
    brouillon?: any;
    scan?: { le: number, appareil: string, nom: string, lieu: string };
    apres?: string;
  }
}

declare global {
  namespace Express {
    interface Request {
      nonce?: string;
      compteurs?: any;
      jeton?: { id: number, nom: string, usage: string };
    }
  }
}

declare module 'http' {
  interface Server {
    protocole?: string;
  }
}
