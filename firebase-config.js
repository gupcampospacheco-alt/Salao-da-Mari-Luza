// Configuração do Firebase do projeto do salão.
// Este arquivo usa o SDK compatível com HTML puro, sem type="module".

window.firebaseConfig = {
  apiKey: "AIzaSyAK2W3Vam_WFzA3tH-bUMwdjxdTaYty7UY",
  authDomain: "salao-ad404.firebaseapp.com",
  projectId: "salao-ad404",
  storageBucket: "salao-ad404.firebasestorage.app",
  messagingSenderId: "463430273423",
  appId: "1:463430273423:web:9902018b546aeb1820e3fa",
  measurementId: "G-VJL98F3ZRQ"
};

// IMPORTANTE:
// Coloque aqui o e-mail EXATO da Mari, igual ao que você criou no Authentication do Firebase.
// Só esse e-mail consegue entrar no painel admin.
window.SALAO_ADMIN_EMAILS = [
  "mari.luza@salao.com"
];

// Coloque aqui os e-mails das funcionárias que podem entrar no painel da profissional.
// A Mari também pode ficar nessa lista.
window.SALAO_PROFISSIONAIS_EMAILS = [
  "mari.luza@salao.com"
];

(function iniciarFirebaseGlobal() {
  try {
    if (!window.firebase) {
      console.warn("Firebase SDK não carregou. O site ainda vai funcionar em modo local para testes.");
      window.firebaseApp = null;
      window.firebaseAuth = null;
      window.firebaseDB = null;
      return;
    }

    if (!firebase.apps.length) {
      firebase.initializeApp(window.firebaseConfig);
    }

    window.firebaseApp = firebase.app();
    window.firebaseAuth = firebase.auth();
    window.firebaseDB = firebase.firestore();

    garantirPersistenciaLocal(window.firebaseAuth).catch((error) => {
      console.warn("Não foi possível configurar login persistente.", error);
    });
  } catch (error) {
    console.error("Erro ao iniciar Firebase:", error);
    window.firebaseApp = null;
    window.firebaseAuth = null;
    window.firebaseDB = null;
  }
})();

function normalizarEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function emailParaIdFirestore(email) {
  return normalizarEmail(email).replace(/[^a-z0-9]/g, "_");
}

function listaEmailsNormalizada(lista) {
  return (Array.isArray(lista) ? lista : [])
    .map(normalizarEmail)
    .filter(Boolean)
    .filter((email) => !email.includes("coloque_o_email"));
}

async function garantirPersistenciaLocal(auth) {
  if (!auth || !window.firebase?.auth?.Auth?.Persistence?.LOCAL) return;
  await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
}

function onAuthStateChanged(auth, callback) {
  if (!auth) {
    callback(null);
    return function cancelar() {};
  }
  return auth.onAuthStateChanged(callback);
}

async function signInWithEmailAndPassword(auth, email, senha) {
  if (!auth) return Promise.reject(new Error("Firebase Auth não carregou. Abra com internet e confira o console."));
  await garantirPersistenciaLocal(auth);
  return auth.signInWithEmailAndPassword(email, senha);
}

async function createUserWithEmailAndPassword(auth, email, senha) {
  if (!auth) return Promise.reject(new Error("Firebase Auth não carregou. Abra com internet e confira o console."));
  await garantirPersistenciaLocal(auth);
  return auth.createUserWithEmailAndPassword(email, senha);
}

function signOut(auth) {
  if (!auth) return Promise.resolve();
  return auth.signOut();
}

function collection(db, nomeColecao) {
  if (!db) return null;
  return db.collection(nomeColecao);
}

function where(campo, operador, valor) {
  return { campo, operador, valor };
}

function query(ref, ...filtros) {
  let q = ref;
  if (!q) return null;

  filtros.forEach((filtro) => {
    if (filtro && filtro.campo) {
      q = q.where(filtro.campo, filtro.operador, filtro.valor);
    }
  });

  return q;
}

function getDocs(ref) {
  if (!ref) return Promise.reject(new Error("Firestore não carregou."));
  return ref.get();
}

function onSnapshot(ref, callback, erroCallback) {
  if (!ref) {
    const error = new Error("Firestore não carregou.");
    if (erroCallback) erroCallback(error);
    return function cancelar() {};
  }
  return ref.onSnapshot(callback, erroCallback);
}

function addDoc(ref, dados) {
  if (!ref) return Promise.reject(new Error("Firestore não carregou."));
  return ref.add(dados);
}

function doc(db, nomeColecao, idDocumento) {
  if (!db) return null;
  return db.collection(nomeColecao).doc(idDocumento);
}

function updateDoc(ref, dados) {
  if (!ref) return Promise.reject(new Error("Firestore não carregou."));
  return ref.update(dados);
}

function getDoc(ref) {
  if (!ref) return Promise.reject(new Error("Firestore não carregou."));
  return ref.get().then((snapshot) => ({
    id: snapshot.id,
    exists: function exists() {
      return Boolean(snapshot.exists);
    },
    data: function data() {
      return snapshot.data();
    }
  }));
}

function setDoc(ref, dados, opcoes) {
  if (!ref) return Promise.reject(new Error("Firestore não carregou."));
  return ref.set(dados, opcoes || {});
}

async function documentoExisteEmColecao(nomeColecao, idsPossiveis) {
  const db = window.firebaseDB;
  if (!db) return false;

  for (const id of idsPossiveis.filter(Boolean)) {
    try {
      const snapshot = await db.collection(nomeColecao).doc(String(id)).get();
      if (snapshot.exists) {
        const dados = snapshot.data() || {};
        return dados.ativo !== false;
      }
    } catch (error) {
      console.warn(`Não consegui verificar ${nomeColecao}/${id}.`, error);
    }
  }

  return false;
}

async function emailExisteEmColecao(nomeColecao, email) {
  const db = window.firebaseDB;
  if (!db || !email) return false;

  try {
    const snapshot = await db.collection(nomeColecao)
      .where("email", "==", email)
      .limit(1)
      .get();

    if (!snapshot.empty) {
      const dados = snapshot.docs[0].data() || {};
      return dados.ativo !== false;
    }
  } catch (error) {
    console.warn(`Não consegui buscar e-mail na coleção ${nomeColecao}.`, error);
  }

  return false;
}

async function usuarioEhAdmin(user) {
  if (!user) return false;

  const email = normalizarEmail(user.email);
  const uid = user.uid;
  const emailsAdmin = listaEmailsNormalizada(window.SALAO_ADMIN_EMAILS);

  if (emailsAdmin.includes(email)) return true;

  // Jeitos extras de liberar a Mari sem precisar mexer no código:
  // 1) Coleção admins com documento usando o e-mail exato dela
  // 2) Coleção admins com documento usando o UID dela
  // 3) Coleção usuarios/{uid} com tipo: "admin" ou admin: true
  const idsPossiveis = [email, emailParaIdFirestore(email), uid];

  if (await documentoExisteEmColecao("admins", idsPossiveis)) return true;
  if (await emailExisteEmColecao("admins", email)) return true;

  const db = window.firebaseDB;
  if (db && uid) {
    try {
      const snapshot = await db.collection("usuarios").doc(uid).get();
      if (snapshot.exists) {
        const dados = snapshot.data() || {};
        if (dados.ativo !== false && (dados.admin === true || dados.tipo === "admin" || dados.role === "admin")) return true;
      }
    } catch (error) {
      console.warn("Não consegui verificar usuarios/{uid} para admin.", error);
    }
  }

  return false;
}

async function usuarioEhProfissional(user) {
  if (!user) return false;

  if (await usuarioEhAdmin(user)) return true;

  const email = normalizarEmail(user.email);
  const uid = user.uid;
  const emailsProfissionais = listaEmailsNormalizada(window.SALAO_PROFISSIONAIS_EMAILS);

  if (emailsProfissionais.includes(email)) return true;

  const idsPossiveis = [email, emailParaIdFirestore(email), uid];

  if (await documentoExisteEmColecao("profissionais", idsPossiveis)) return true;
  if (await documentoExisteEmColecao("barbeiros", idsPossiveis)) return true;
  if (await emailExisteEmColecao("profissionais", email)) return true;
  if (await emailExisteEmColecao("barbeiros", email)) return true;

  const db = window.firebaseDB;
  if (db && uid) {
    try {
      const snapshot = await db.collection("usuarios").doc(uid).get();
      if (snapshot.exists) {
        const dados = snapshot.data() || {};
        if (dados.ativo !== false && ["profissional", "funcionaria", "funcionária", "admin"].includes(dados.tipo || dados.role)) return true;
      }
    } catch (error) {
      console.warn("Não consegui verificar usuarios/{uid} para profissional.", error);
    }
  }

  return false;
}
