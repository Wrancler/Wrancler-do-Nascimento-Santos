// ============================================================
// CONFIGURAÇÃO — edite só este arquivo para conectar ao Firebase.
// Enquanto apiKey estiver vazio, o sistema roda em MODO DEMONSTRAÇÃO
// (dados de exemplo salvos apenas neste navegador).
// ============================================================

export const firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

// Identificador do "cofre" do casal no Firestore (couples/{COUPLE_ID}/...)
export const COUPLE_ID = 'wrancler-jenifer';

// E-mails das duas contas criadas no Firebase Authentication.
// Precisam ser os mesmos colocados no firestore.rules.
export const PEOPLE = {
  wrancler: { id: 'wrancler', nome: 'Wrancler', email: '' },
  jenifer: { id: 'jenifer', nome: 'Jenifer', email: '' },
};

export const DEMO_MODE = !firebaseConfig.apiKey;
