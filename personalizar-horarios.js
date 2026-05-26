const auth = window.firebaseAuth || null;
const db = window.firebaseDB || null;

const barbeiroLogado = document.getElementById("barbeiroLogado");
const btnSair = document.getElementById("btnSair");
const formConfigAgenda = document.getElementById("formConfigAgenda");
const agendaNome = document.getElementById("agendaNome");
const horaInicio = document.getElementById("horaInicio");
const horaFim = document.getElementById("horaFim");
const intervaloMinutos = document.getElementById("intervaloMinutos");
const bloqueiosAgenda = document.getElementById("bloqueiosAgenda");
const btnUsarPadrao = document.getElementById("btnUsarPadrao");
const mensagemConfigAgenda = document.getElementById("mensagemConfigAgenda");

let usuarioAtual = null;
let usuarioAtualEhAdmin = false;
let configOriginal = {};

const CONFIG_PADRAO = {
  nome: "Mari",
  horaInicio: "09:00",
  horaFim: "18:00",
  intervaloMinutos: 60,
  bloqueios: ["12:00"],
  diasFechados: [0],
  ativo: true,
  mostrarNoSite: true,
  cargo: "Cabeleireira",
  bio: "Cortes, escovas, hidratações, coloração e cuidados de beleza."
};

const NOMES_PADRAO_POR_EMAIL = {
  "mari@salaodamari.com": "Mari"
};

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "login.html";
    return;
  }

  const podeEntrarProfissional = await usuarioEhProfissional(user);

  if (!podeEntrarProfissional) {
    barbeiroLogado.textContent = `Acesso negado para: ${user.email}`;
    alert("Acesso negado. Essa conta não está cadastrada como profissional do salão.");
    await signOut(auth);
    window.location.href = "login.html";
    return;
  }

  usuarioAtual = user;
  usuarioAtualEhAdmin = await usuarioEhAdmin(user);
  barbeiroLogado.textContent = usuarioAtualEhAdmin
    ? `Logado como: ${user.email} · Mari/Admin`
    : `Logado como: ${user.email}`;

  await carregarConfiguracaoAgenda(user.email);
});

function emailNormalizado(email) {
  return String(email || "").trim().toLowerCase();
}

function idConfigBarbeiro(email) {
  return emailNormalizado(email).replace(/[^a-z0-9]/g, "_");
}

function horaValida(valor) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(valor || ""));
}

function horaParaMinutos(hora) {
  const [h, m] = String(hora || "00:00").split(":").map(Number);
  return (h * 60) + (m || 0);
}

function nomePadrao(email) {
  const emailLimpo = emailNormalizado(email);
  return NOMES_PADRAO_POR_EMAIL[emailLimpo]
    || String(emailLimpo || "Mari")
      .split("@")[0]
      .replace(/[._-]/g, " ")
      .replace(/\b\w/g, (letra) => letra.toUpperCase());
}

function normalizarBloqueios(texto) {
  return String(texto || "")
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .filter(horaValida)
    .filter((hora, index, lista) => lista.indexOf(hora) === index)
    .sort();
}

function obterDiasFechadosMarcados() {
  return [...document.querySelectorAll('input[name="diasFechados"]:checked')]
    .map((input) => Number(input.value));
}

function marcarDiasFechados(dias = []) {
  const normalizados = Array.isArray(dias) ? dias.map(Number) : [];
  document.querySelectorAll('input[name="diasFechados"]').forEach((input) => {
    input.checked = normalizados.includes(Number(input.value));
  });
}

function preencherFormularioConfig(config) {
  const dados = { ...CONFIG_PADRAO, ...config };
  agendaNome.value = dados.nome || nomePadrao(usuarioAtual?.email);
  horaInicio.value = dados.horaInicio || "09:00";
  horaFim.value = dados.horaFim || "18:00";
  intervaloMinutos.value = String(dados.intervaloMinutos || 60);
  bloqueiosAgenda.value = Array.isArray(dados.bloqueios) ? dados.bloqueios.join(", ") : "";
  marcarDiasFechados(Array.isArray(dados.diasFechados) ? dados.diasFechados : [0]);
}

function mostrarMensagemConfig(texto, tipo = "normal") {
  mensagemConfigAgenda.textContent = texto;
  mensagemConfigAgenda.className = "vazio mensagem-config";
  if (tipo === "sucesso") mensagemConfigAgenda.classList.add("sucesso");
  if (tipo === "erro") mensagemConfigAgenda.classList.add("erro");
}

function configPadraoParaUsuario(email) {
  return {
    ...CONFIG_PADRAO,
    nome: nomePadrao(email),
    email: emailNormalizado(email),
    emailProfissional: emailNormalizado(email),
    emailBarbeiro: emailNormalizado(email)
  };
}

async function buscarPorDocumento(colecao, id) {
  if (!db || !id) return null;
  try {
    const snapshot = await getDoc(doc(db, colecao, id));
    if (snapshot.exists()) return { id: snapshot.id, ...(snapshot.data() || {}) };
  } catch (error) {
    console.warn(`Não consegui buscar ${colecao}/${id}.`, error);
  }
  return null;
}

async function buscarPorEmail(colecao, email) {
  if (!db || !email) return null;

  const campos = ["email", "emailProfissional", "emailBarbeiro"];

  for (const campo of campos) {
    try {
      const snapshot = await db.collection(colecao).where(campo, "==", email).limit(1).get();
      if (!snapshot.empty) {
        const docEncontrado = snapshot.docs[0];
        return { id: docEncontrado.id, ...(docEncontrado.data() || {}) };
      }
    } catch (error) {
      console.warn(`Não consegui buscar ${colecao} por ${campo}.`, error);
    }
  }

  return null;
}

async function buscarConfigProfissional(user) {
  const email = emailNormalizado(user?.email);
  const ids = [idConfigBarbeiro(email), user?.uid].filter(Boolean);
  const colecoes = ["profissionais", "barbeiros", "usuarios"];

  for (const colecao of colecoes) {
    for (const id of ids) {
      const dados = await buscarPorDocumento(colecao, id);
      if (dados) return dados;
    }
  }

  for (const colecao of ["profissionais", "barbeiros", "usuarios"]) {
    const dados = await buscarPorEmail(colecao, email);
    if (dados) return dados;
  }

  return null;
}

async function carregarConfiguracaoAgenda(email) {
  mostrarMensagemConfig("Carregando configuração...");

  try {
    const configSalva = await buscarConfigProfissional(usuarioAtual);

    if (configSalva) {
      configOriginal = configSalva;
      preencherFormularioConfig({ ...configPadraoParaUsuario(email), ...configSalva });
      mostrarMensagemConfig("Configuração carregada. Qualquer alteração aqui muda os horários do agendamento.", "sucesso");
      return;
    }

    configOriginal = {};
    preencherFormularioConfig(configPadraoParaUsuario(email));
    mostrarMensagemConfig("Você ainda não salvou horários personalizados. O site está usando o padrão.");
  } catch (error) {
    console.error("Erro ao carregar configuração:", error);
    preencherFormularioConfig(configPadraoParaUsuario(email));
    mostrarMensagemConfig("Não consegui carregar a configuração. Confira as regras do Firebase.", "erro");
  }
}

function montarDadosAgenda() {
  const nome = agendaNome.value.trim();
  const inicio = horaInicio.value;
  const fim = horaFim.value;
  const intervalo = Number(intervaloMinutos.value);
  const bloqueios = normalizarBloqueios(bloqueiosAgenda.value);
  const diasFechados = obterDiasFechadosMarcados();
  const email = emailNormalizado(usuarioAtual?.email);
  const agora = new Date().toISOString();
  const adminPreservado = usuarioAtualEhAdmin || configOriginal.admin === true || configOriginal.tipo === "admin" || configOriginal.role === "admin";

  return {
    nome,
    nomeProfissional: nome,
    profissional: nome,
    barbeiro: nome,
    email,
    emailProfissional: email,
    emailBarbeiro: email,
    uid: usuarioAtual?.uid || configOriginal.uid || "",
    telefone: configOriginal.telefone || "",
    cargo: configOriginal.cargo || configOriginal.especialidade || "Cabeleireira",
    especialidade: configOriginal.especialidade || configOriginal.cargo || "Cabeleireira",
    bio: configOriginal.bio || configOriginal.descricao || "Cortes, escovas, hidratações, coloração e cuidados de beleza.",
    descricao: configOriginal.descricao || configOriginal.bio || "Cortes, escovas, hidratações, coloração e cuidados de beleza.",
    horaInicio: inicio,
    horaFim: fim,
    intervaloMinutos: intervalo,
    bloqueios,
    diasFechados,
    ativo: configOriginal.ativo !== false,
    mostrarNoSite: configOriginal.mostrarNoSite !== false,
    tipo: "profissional",
    role: "profissional",
    admin: false,
    adminPreservado,
    atualizadoEm: agora,
    criadoEm: configOriginal.criadoEm || agora,
    idCompatibilidade: idConfigBarbeiro(email)
  };
}

function validarDadosAgenda(dados) {
  if (!dados.nome || !horaValida(dados.horaInicio) || !horaValida(dados.horaFim)) {
    return "Preencha nome, início e fim corretamente.";
  }

  if (horaParaMinutos(dados.horaInicio) >= horaParaMinutos(dados.horaFim)) {
    return "O início precisa ser antes do fim do atendimento.";
  }

  if (![30, 45, 60, 90].includes(dados.intervaloMinutos)) {
    return "Escolha um intervalo válido.";
  }

  return "";
}

async function salvarConfiguracaoAgenda() {
  if (!usuarioAtual) return;

  const dados = montarDadosAgenda();
  const erroValidacao = validarDadosAgenda(dados);

  if (erroValidacao) {
    mostrarMensagemConfig(erroValidacao, "erro");
    return;
  }

  mostrarMensagemConfig("Salvando horários...");

  const idEmail = idConfigBarbeiro(dados.email);
  const idUid = usuarioAtual.uid;
  const adminPreservado = dados.adminPreservado;
  const dadosProfissional = { ...dados };
  delete dadosProfissional.adminPreservado;

  // A Mari pode ser admin e profissional ao mesmo tempo. Aqui preserva o admin dela no documento usuarios/{uid}.
  const dadosUsuario = {
    uid: idUid,
    nome: dados.nome,
    nomeProfissional: dados.nome,
    profissional: dados.nome,
    barbeiro: dados.nome,
    email: dados.email,
    emailProfissional: dados.email,
    emailBarbeiro: dados.email,
    horaInicio: dados.horaInicio,
    horaFim: dados.horaFim,
    intervaloMinutos: dados.intervaloMinutos,
    bloqueios: dados.bloqueios,
    diasFechados: dados.diasFechados,
    telefone: dados.telefone,
    cargo: dados.cargo,
    especialidade: dados.especialidade,
    bio: dados.bio,
    descricao: dados.descricao,
    mostrarNoSite: dados.mostrarNoSite,
    ativo: dados.ativo,
    tipo: adminPreservado ? "admin" : "profissional",
    role: adminPreservado ? "admin" : "profissional",
    admin: adminPreservado,
    atualizadoEm: dados.atualizadoEm,
    criadoEm: configOriginal.criadoEm || dados.criadoEm
  };

  try {
    const gravacoes = [
      setDoc(doc(db, "profissionais", idEmail), dadosProfissional, { merge: true }),
      setDoc(doc(db, "barbeiros", idEmail), dadosProfissional, { merge: true }),
      setDoc(doc(db, "usuarios", idUid), dadosUsuario, { merge: true })
    ];

    // Também salva usando o UID como ID. Assim funciona mesmo se alguma parte do site procurar pelo UID.
    if (idUid) {
      gravacoes.push(setDoc(doc(db, "profissionais", idUid), dadosProfissional, { merge: true }));
      gravacoes.push(setDoc(doc(db, "barbeiros", idUid), dadosProfissional, { merge: true }));
    }

    // Se a Mari for admin por documento, não deixa ela perder esse acesso ao salvar horários.
    if (adminPreservado) {
      gravacoes.push(setDoc(doc(db, "admins", idEmail), {
        email: dados.email,
        uid: idUid,
        nome: dados.nome,
        ativo: true,
        atualizadoEm: dados.atualizadoEm
      }, { merge: true }));
    }

    await Promise.all(gravacoes);

    configOriginal = { ...configOriginal, ...dadosProfissional, ...dadosUsuario };
    preencherFormularioConfig(dadosProfissional);
    mostrarMensagemConfig("Horários salvos! Agora o agendamento dos clientes já usa esses horários da Mari/funcionária.", "sucesso");
  } catch (error) {
    console.error("Erro ao salvar configuração:", error);
    let texto = error.message || "Erro desconhecido.";
    if ((error.code || "").includes("permission-denied")) {
      texto = "O Firebase bloqueou a gravação. Confira as regras do Firestore.";
    }
    mostrarMensagemConfig(`Erro ao salvar: ${texto}`, "erro");
  }
}

formConfigAgenda.addEventListener("submit", async (e) => {
  e.preventDefault();
  await salvarConfiguracaoAgenda();
});

btnUsarPadrao.addEventListener("click", () => {
  if (!usuarioAtual) return;
  preencherFormularioConfig(configPadraoParaUsuario(usuarioAtual.email));
  mostrarMensagemConfig("Padrão preenchido. Clique em salvar para aplicar.");
});

btnSair.addEventListener("click", async (e) => {
  e.preventDefault();
  try {
    await signOut(auth);
    window.location.href = "login.html";
  } catch (error) {
    console.error("Erro ao sair:", error);
  }
});
