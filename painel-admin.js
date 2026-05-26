const auth = window.firebaseAuth || null;
const db = window.firebaseDB || null;

const listaAdmin = document.getElementById("listaAdmin");
const adminLogado = document.getElementById("adminLogado");
const btnSair = document.getElementById("btnSair");
const filtroBarbeiro = document.getElementById("filtroBarbeiro");
const faturamentoEl = document.getElementById("faturamentoAdmin");
const totalAgendamentosEl = document.getElementById("totalAgendamentos");
const clientesUnicosEl = document.getElementById("clientesUnicos");
const agendamentosHojeEl = document.getElementById("agendamentosHoje");

const formFuncionario = document.getElementById("formFuncionario");
const funcionarioModoEdicao = document.getElementById("funcionarioModoEdicao");
const funcionarioEmailOriginal = document.getElementById("funcionarioEmailOriginal");
const funcionarioNome = document.getElementById("funcionarioNome");
const funcionarioEmail = document.getElementById("funcionarioEmail");
const funcionarioSenha = document.getElementById("funcionarioSenha");
const funcionarioTelefone = document.getElementById("funcionarioTelefone");
const funcionarioCargo = document.getElementById("funcionarioCargo");
const funcionarioHoraInicio = document.getElementById("funcionarioHoraInicio");
const funcionarioHoraFim = document.getElementById("funcionarioHoraFim");
const funcionarioIntervalo = document.getElementById("funcionarioIntervalo");
const funcionarioBio = document.getElementById("funcionarioBio");
const funcionarioBloqueios = document.getElementById("funcionarioBloqueios");
const funcionarioMostrarSite = document.getElementById("funcionarioMostrarSite");
const funcionarioAtivo = document.getElementById("funcionarioAtivo");
const btnSalvarFuncionario = document.getElementById("btnSalvarFuncionario");
const btnCancelarEdicaoFuncionario = document.getElementById("btnCancelarEdicaoFuncionario");
const mensagemFuncionario = document.getElementById("mensagemFuncionario");
const listaFuncionarios = document.getElementById("listaFuncionarios");

let agendamentosCache = [];
let funcionariosCache = [];
let unsubscribeFuncionarios = null;
let unsubscribeAgendamentos = null;
let adminAtual = null;

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "login.html";
    return;
  }

  const podeEntrarAdmin = await usuarioEhAdmin(user);

  if (!podeEntrarAdmin) {
    adminLogado.textContent = `Acesso negado para: ${user.email}`;
    alert("Acesso negado. Só a conta da Mari pode abrir o painel admin.");

    const podeEntrarProfissional = await usuarioEhProfissional(user);
    if (podeEntrarProfissional) {
      window.location.href = "painel-barbeiro.html";
    } else {
      await signOut(auth);
      window.location.href = "login.html";
    }
    return;
  }

  adminAtual = user;
  adminLogado.textContent = `Admin: ${user.email}`;
  carregarFuncionariosTempoReal();
  carregarTudoTempoReal();
});

function escaparHTML(valor) {
  return String(valor ?? "").replace(/[&<>'"]/g, (caractere) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#039;",
    '"': "&quot;"
  }[caractere]));
}

function hojeEmFormatoISO() {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function formatarDataBR(dataISO) {
  if (!dataISO || !dataISO.includes("-")) return dataISO || "-";
  const [ano, mes, dia] = dataISO.split("-");
  return `${dia}/${mes}/${ano}`;
}

function emailId(email) {
  return normalizarEmail(email).replace(/[^a-z0-9]/g, "_");
}

function horaValida(valor) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(valor || ""));
}

function horaParaMinutos(hora) {
  const [h, m] = String(hora || "00:00").split(":").map(Number);
  return (h * 60) + (m || 0);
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
  return [...document.querySelectorAll('input[name="funcionarioDiasFechados"]:checked')]
    .map((input) => Number(input.value));
}

function marcarDiasFechados(dias = []) {
  const normalizados = dias.map(Number);
  document.querySelectorAll('input[name="funcionarioDiasFechados"]').forEach((input) => {
    input.checked = normalizados.includes(Number(input.value));
  });
}

function iniciaisDoNome(nome) {
  const partes = String(nome || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (partes.length === 0) return "--";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function mostrarMensagemFuncionario(texto, tipo = "normal") {
  mensagemFuncionario.textContent = texto;
  mensagemFuncionario.className = "campo-largo vazio mensagem-config";
  if (tipo === "sucesso") mensagemFuncionario.classList.add("sucesso");
  if (tipo === "erro") mensagemFuncionario.classList.add("erro");
}

function mensagemErroFirebase(error) {
  const code = error?.code || "";

  if (code.includes("email-already-in-use")) {
    return "Esse e-mail já existe no Authentication. Vou salvar/atualizar o perfil dessa funcionária no site.";
  }

  if (code.includes("weak-password")) return "A senha precisa ter pelo menos 6 caracteres.";
  if (code.includes("invalid-email")) return "O e-mail informado é inválido.";
  if (code.includes("operation-not-allowed")) return "Ative Email/Password no Firebase Authentication.";
  if (code.includes("permission-denied")) return "O Firestore bloqueou a gravação. Confira as regras do Firebase.";

  return error?.message || "Erro desconhecido.";
}

function calcularFaturamento(lista) {
  const valores = { "Corte Feminino": 60, "Escova Modelada": 45, "Hidratação": 80, "Coloração": 120 };
  return lista.reduce((total, item) => {
    if ((item.status || "pendente") === "cancelado") return total;
    return total + (valores[item.servico] || 0);
  }, 0);
}

function calcularClientesUnicos(lista) {
  const clientes = new Set(lista.map((item) => item.telefone).filter(Boolean));
  return clientes.size;
}

function ordenarAgendamentos(lista) {
  return [...lista].sort((a, b) => `${a.data || ""} ${a.hora || ""}`.localeCompare(`${b.data || ""} ${b.hora || ""}`));
}

function nomeFuncionario(dados) {
  return dados.nome || dados.nomeProfissional || dados.profissional || dados.barbeiro || "Sem nome";
}

function funcionariosAtivosParaFiltro() {
  const nomes = funcionariosCache
    .filter((item) => item.ativo !== false)
    .map((item) => item.nome)
    .filter(Boolean);

  const nomesAgendamentos = agendamentosCache.map((item) => item.barbeiro || item.profissional || item.nomeProfissional).filter(Boolean);
  return [...new Set([...nomes, ...nomesAgendamentos])].sort();
}

function atualizarFiltroBarbeiros() {
  const selecionado = filtroBarbeiro.value || "todos";
  const nomes = funcionariosAtivosParaFiltro();

  filtroBarbeiro.innerHTML = '<option value="todos">Todas as profissionais</option>';

  nomes.forEach((nome) => {
    const option = document.createElement("option");
    option.value = nome;
    option.textContent = nome;
    filtroBarbeiro.appendChild(option);
  });

  if (selecionado === "todos" || nomes.includes(selecionado)) {
    filtroBarbeiro.value = selecionado;
  }
}

function carregarTudoTempoReal() {
  const ref = collection(db, "agendamentos");

  if (unsubscribeAgendamentos) unsubscribeAgendamentos();

  unsubscribeAgendamentos = onSnapshot(ref, (snapshot) => {
    agendamentosCache = snapshot.docs.map((docItem) => ({
      id: docItem.id,
      ...docItem.data()
    }));

    atualizarFiltroBarbeiros();
    renderizarAdmin();
  }, (error) => {
    console.error("Erro ao carregar admin:", error);
    listaAdmin.innerHTML = `<p class="vazio">Erro ao carregar agendamentos: ${escaparHTML(error.message)}</p>`;
  });
}

function filtrarPorBarbeiro(lista) {
  const barbeiroSelecionado = filtroBarbeiro.value;
  if (barbeiroSelecionado === "todos") return lista;
  return lista.filter((item) => [item.barbeiro, item.profissional, item.nomeProfissional].includes(barbeiroSelecionado));
}

function atualizarDashboard(lista) {
  const hojeISO = hojeEmFormatoISO();

  faturamentoEl.textContent = `R$ ${calcularFaturamento(lista)}`;
  totalAgendamentosEl.textContent = lista.length;
  clientesUnicosEl.textContent = calcularClientesUnicos(lista);
  agendamentosHojeEl.textContent = lista.filter((item) => item.data === hojeISO).length;
}

function renderizarAdmin() {
  const listaFiltrada = ordenarAgendamentos(filtrarPorBarbeiro(agendamentosCache));
  atualizarDashboard(listaFiltrada);

  if (listaFiltrada.length === 0) {
    listaAdmin.innerHTML = '<p class="vazio">Nenhum agendamento encontrado.</p>';
    return;
  }

  listaAdmin.innerHTML = listaFiltrada.map((dados) => {
    const statusAtual = dados.status || "pendente";

    return `
      <article class="agendamento-card">
        <div class="card-topo">
          <h3>${escaparHTML(dados.nome || "Cliente sem nome")}</h3>
          <span class="status ${escaparHTML(statusAtual)}">${escaparHTML(statusAtual)}</span>
        </div>
        <p><strong>Profissional:</strong> ${escaparHTML(dados.barbeiro || dados.profissional || dados.nomeProfissional || "-")}</p>
        <p><strong>Serviço:</strong> ${escaparHTML(dados.servico || "-")}</p>
        <p><strong>Data:</strong> ${formatarDataBR(dados.data)}</p>
        <p><strong>Hora:</strong> ${escaparHTML(dados.hora || "-")}</p>
        <p><strong>Telefone:</strong> ${escaparHTML(dados.telefone || "-")}</p>
        <p><strong>E-mail do cliente:</strong> ${escaparHTML(dados.emailCliente || "Não logado")}</p>
      </article>
    `;
  }).join("");
}

function normalizarFuncionario(docItem) {
  const dados = docItem.data() || {};
  const nome = nomeFuncionario(dados);
  const email = normalizarEmail(dados.email || dados.emailBarbeiro || "");

  return {
    id: docItem.id,
    nome,
    email,
    telefone: dados.telefone || "",
    cargo: dados.cargo || dados.especialidade || "Profissional do salão",
    bio: dados.bio || dados.descricao || dados.especialidades || "Cortes, escovas, hidratações e cuidados de beleza.",
    horaInicio: dados.horaInicio || dados.inicio || "09:00",
    horaFim: dados.horaFim || dados.fim || "18:00",
    intervaloMinutos: Number(dados.intervaloMinutos || dados.intervalo || 60),
    bloqueios: Array.isArray(dados.bloqueios) ? dados.bloqueios : [],
    diasFechados: Array.isArray(dados.diasFechados) ? dados.diasFechados.map(Number) : [0],
    mostrarNoSite: dados.mostrarNoSite !== false,
    ativo: dados.ativo !== false,
    uid: dados.uid || "",
    criadoEm: dados.criadoEm || "",
    atualizadoEm: dados.atualizadoEm || ""
  };
}

function carregarFuncionariosTempoReal() {
  if (unsubscribeFuncionarios) unsubscribeFuncionarios();

  unsubscribeFuncionarios = onSnapshot(collection(db, "profissionais"), (snapshot) => {
    funcionariosCache = snapshot.docs.map(normalizarFuncionario)
      .sort((a, b) => a.nome.localeCompare(b.nome));

    atualizarFiltroBarbeiros();
    renderizarFuncionarios();
  }, (error) => {
    console.error("Erro ao carregar funcionárias:", error);
    listaFuncionarios.innerHTML = `<p class="vazio">Erro ao carregar funcionárias: ${escaparHTML(error.message)}</p>`;
  });
}

function renderizarFuncionarios() {
  if (funcionariosCache.length === 0) {
    listaFuncionarios.innerHTML = '<p class="vazio">Nenhuma funcionária cadastrada ainda. Cadastre a Mari e as outras profissionais aqui.</p>';
    return;
  }

  listaFuncionarios.innerHTML = funcionariosCache.map((funcionario) => {
    const status = funcionario.ativo ? "Ativa" : "Inativa";
    const site = funcionario.mostrarNoSite ? "Sim" : "Não";

    return `
      <article class="agendamento-card funcionario-card" data-email="${escaparHTML(funcionario.email)}">
        <div class="card-topo">
          <h3>${escaparHTML(funcionario.nome)}</h3>
          <span class="status ${funcionario.ativo ? "confirmado" : "cancelado"}">${status}</span>
        </div>
        <p><strong>E-mail:</strong> ${escaparHTML(funcionario.email || "-")}</p>
        <p><strong>WhatsApp:</strong> ${escaparHTML(funcionario.telefone || "-")}</p>
        <p><strong>Cargo:</strong> ${escaparHTML(funcionario.cargo || "-")}</p>
        <p><strong>Site principal:</strong> ${site}</p>
        <p><strong>Agenda:</strong> ${escaparHTML(funcionario.horaInicio)} até ${escaparHTML(funcionario.horaFim)} · intervalo de ${escaparHTML(funcionario.intervaloMinutos)} min</p>
        <p><strong>Pausas:</strong> ${funcionario.bloqueios.length ? escaparHTML(funcionario.bloqueios.join(", ")) : "Nenhuma"}</p>
        <div class="card-acoes">
          <button class="btn-acao btn-pendente" data-acao="editar" data-email="${escaparHTML(funcionario.email)}">Editar dados</button>
          <button class="btn-acao ${funcionario.ativo ? "btn-cancelado" : "btn-atendido"}" data-acao="toggle" data-email="${escaparHTML(funcionario.email)}">
            ${funcionario.ativo ? "Desativar" : "Ativar"}
          </button>
          <button class="btn-acao btn-modal-secundario" data-acao="reset" data-email="${escaparHTML(funcionario.email)}">Enviar redefinição de senha</button>
        </div>
      </article>
    `;
  }).join("");
}

function dadosFormularioFuncionario() {
  const nome = funcionarioNome.value.trim();
  const email = normalizarEmail(funcionarioEmail.value);
  const senha = funcionarioSenha.value;
  const telefone = funcionarioTelefone.value.trim();
  const cargo = funcionarioCargo.value.trim();
  const horaInicio = funcionarioHoraInicio.value;
  const horaFim = funcionarioHoraFim.value;
  const intervaloMinutos = Number(funcionarioIntervalo.value || 60);
  const bio = funcionarioBio.value.trim();
  const bloqueios = normalizarBloqueios(funcionarioBloqueios.value);
  const diasFechados = obterDiasFechadosMarcados();
  const mostrarNoSite = funcionarioMostrarSite.checked;
  const ativo = funcionarioAtivo.checked;

  return {
    nome,
    email,
    senha,
    telefone,
    cargo,
    horaInicio,
    horaFim,
    intervaloMinutos,
    bio,
    bloqueios,
    diasFechados,
    mostrarNoSite,
    ativo
  };
}

function validarFuncionario(dados) {
  if (!dados.nome || !dados.email) return "Preencha nome e e-mail.";
  if (funcionarioModoEdicao.value === "novo" && !dados.senha) return "Para criar uma conta nova, coloque uma senha inicial.";
  if (dados.senha && dados.senha.length < 6) return "A senha precisa ter pelo menos 6 caracteres.";
  if (!horaValida(dados.horaInicio) || !horaValida(dados.horaFim)) return "Preencha início e fim do atendimento corretamente.";
  if (horaParaMinutos(dados.horaInicio) >= horaParaMinutos(dados.horaFim)) return "O início precisa ser antes do fim do atendimento.";
  if (![30, 45, 60, 90].includes(dados.intervaloMinutos)) return "Escolha um intervalo válido.";
  return "";
}

async function criarUsuarioAuthSemDeslogarAdmin(email, senha) {
  if (!senha) return { uid: "", contaCriada: false, contaJaExistia: false };
  if (!window.firebase) throw new Error("Firebase não carregou.");

  const nomeAppSecundario = `CadastroFuncionario_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const appSecundario = firebase.initializeApp(window.firebaseConfig, nomeAppSecundario);
  const authSecundario = firebase.auth(appSecundario);

  try {
    if (firebase.auth.Auth?.Persistence?.NONE) {
      await authSecundario.setPersistence(firebase.auth.Auth.Persistence.NONE);
    }

    const credencial = await authSecundario.createUserWithEmailAndPassword(email, senha);
    const uid = credencial.user?.uid || "";
    await authSecundario.signOut().catch(() => {});
    await appSecundario.delete().catch(() => {});
    return { uid, contaCriada: true, contaJaExistia: false };
  } catch (error) {
    await authSecundario.signOut().catch(() => {});
    await appSecundario.delete().catch(() => {});

    if ((error?.code || "").includes("email-already-in-use")) {
      return { uid: "", contaCriada: false, contaJaExistia: true };
    }

    throw error;
  }
}

function montarDocumentoFuncionario(dados, extra = {}) {
  const agora = new Date().toISOString();
  const id = emailId(dados.email);

  return {
    uid: extra.uid || undefined,
    nome: dados.nome,
    nomeProfissional: dados.nome,
    profissional: dados.nome,
    barbeiro: dados.nome,
    email: dados.email,
    emailProfissional: dados.email,
    emailBarbeiro: dados.email,
    telefone: dados.telefone,
    cargo: dados.cargo || "Profissional do salão",
    especialidade: dados.cargo || "Profissional do salão",
    bio: dados.bio || "Cortes, escovas, hidratações e cuidados de beleza.",
    descricao: dados.bio || "Cortes, escovas, hidratações e cuidados de beleza.",
    iniciais: iniciaisDoNome(dados.nome),
    horaInicio: dados.horaInicio,
    horaFim: dados.horaFim,
    intervaloMinutos: dados.intervaloMinutos,
    bloqueios: dados.bloqueios,
    diasFechados: dados.diasFechados,
    mostrarNoSite: dados.mostrarNoSite,
    ativo: dados.ativo,
    tipo: "profissional",
    role: "profissional",
    admin: false,
    atualizadoEm: agora,
    criadoEm: extra.criadoEm || agora,
    criadoPor: adminAtual?.email || "admin",
    idCompatibilidade: id
  };
}

async function salvarPerfilFuncionario(dados, extra = {}) {
  const id = emailId(dados.email);
  const documento = montarDocumentoFuncionario(dados, extra);
  const dadosSemUndefined = Object.fromEntries(Object.entries(documento).filter(([, valor]) => valor !== undefined));

  await Promise.all([
    setDoc(doc(db, "profissionais", id), dadosSemUndefined, { merge: true }),
    setDoc(doc(db, "barbeiros", id), dadosSemUndefined, { merge: true })
  ]);

  if (extra.uid) {
    await setDoc(doc(db, "usuarios", extra.uid), {
      uid: extra.uid,
      nome: dados.nome,
      email: dados.email,
      tipo: "profissional",
      role: "profissional",
      admin: false,
      ativo: dados.ativo,
      atualizadoEm: new Date().toISOString()
    }, { merge: true });
  }
}

function limparFormularioFuncionario() {
  formFuncionario.reset();
  funcionarioModoEdicao.value = "novo";
  funcionarioEmailOriginal.value = "";
  funcionarioEmail.disabled = false;
  funcionarioHoraInicio.value = "09:00";
  funcionarioHoraFim.value = "18:00";
  funcionarioIntervalo.value = "60";
  funcionarioMostrarSite.checked = true;
  funcionarioAtivo.checked = true;
  marcarDiasFechados([0]);
  btnSalvarFuncionario.textContent = "Criar funcionária";
  mostrarMensagemFuncionario("");
}

function preencherFormularioParaEditar(funcionario) {
  funcionarioModoEdicao.value = "editar";
  funcionarioEmailOriginal.value = funcionario.email;
  funcionarioNome.value = funcionario.nome;
  funcionarioEmail.value = funcionario.email;
  funcionarioEmail.disabled = true;
  funcionarioSenha.value = "";
  funcionarioTelefone.value = funcionario.telefone || "";
  funcionarioCargo.value = funcionario.cargo || "";
  funcionarioHoraInicio.value = funcionario.horaInicio || "09:00";
  funcionarioHoraFim.value = funcionario.horaFim || "18:00";
  funcionarioIntervalo.value = String(funcionario.intervaloMinutos || 60);
  funcionarioBio.value = funcionario.bio || "";
  funcionarioBloqueios.value = Array.isArray(funcionario.bloqueios) ? funcionario.bloqueios.join(", ") : "";
  funcionarioMostrarSite.checked = funcionario.mostrarNoSite !== false;
  funcionarioAtivo.checked = funcionario.ativo !== false;
  marcarDiasFechados(Array.isArray(funcionario.diasFechados) ? funcionario.diasFechados : [0]);
  btnSalvarFuncionario.textContent = "Salvar alterações";
  mostrarMensagemFuncionario("Editando funcionária. A senha em branco não altera o login.");
  document.getElementById("funcionarios")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function salvarFuncionario(evento) {
  evento.preventDefault();

  const dados = dadosFormularioFuncionario();
  const erroValidacao = validarFuncionario(dados);

  if (erroValidacao) {
    mostrarMensagemFuncionario(erroValidacao, "erro");
    return;
  }

  btnSalvarFuncionario.disabled = true;
  mostrarMensagemFuncionario("Salvando funcionária...");

  try {
    const modo = funcionarioModoEdicao.value;
    let resultadoConta = { uid: "", contaCriada: false, contaJaExistia: false };

    if (modo === "novo") {
      resultadoConta = await criarUsuarioAuthSemDeslogarAdmin(dados.email, dados.senha);
    }

    await salvarPerfilFuncionario(dados, { uid: resultadoConta.uid });

    if (resultadoConta.contaCriada) {
      mostrarMensagemFuncionario("Funcionária criada! Ela já pode entrar na Área da Profissional com esse e-mail e senha.", "sucesso");
    } else if (resultadoConta.contaJaExistia) {
      mostrarMensagemFuncionario("Esse e-mail já existia no Authentication. Atualizei o perfil e liberei como profissional.", "sucesso");
    } else {
      mostrarMensagemFuncionario("Dados da funcionária atualizados com sucesso.", "sucesso");
    }

    limparFormularioFuncionario();
  } catch (error) {
    console.error("Erro ao salvar funcionária:", error);
    mostrarMensagemFuncionario(`Erro: ${mensagemErroFirebase(error)}`, "erro");
  } finally {
    btnSalvarFuncionario.disabled = false;
  }
}

async function alternarStatusFuncionario(email) {
  const funcionario = funcionariosCache.find((item) => item.email === email);
  if (!funcionario) return;

  const novoStatus = !funcionario.ativo;
  const id = emailId(email);

  try {
    await Promise.all([
      setDoc(doc(db, "profissionais", id), { ativo: novoStatus, atualizadoEm: new Date().toISOString() }, { merge: true }),
      setDoc(doc(db, "barbeiros", id), { ativo: novoStatus, atualizadoEm: new Date().toISOString() }, { merge: true })
    ]);

    if (funcionario.uid) {
      await setDoc(doc(db, "usuarios", funcionario.uid), { ativo: novoStatus, atualizadoEm: new Date().toISOString() }, { merge: true });
    }

    mostrarMensagemFuncionario(novoStatus ? "Funcionária ativada no agendamento." : "Funcionária desativada do agendamento.", "sucesso");
  } catch (error) {
    console.error("Erro ao alterar status:", error);
    mostrarMensagemFuncionario(`Erro ao alterar status: ${mensagemErroFirebase(error)}`, "erro");
  }
}

async function enviarRedefinicaoSenha(email) {
  if (!email) return;

  try {
    await auth.sendPasswordResetEmail(email);
    mostrarMensagemFuncionario(`Enviei um e-mail de redefinição de senha para ${email}.`, "sucesso");
  } catch (error) {
    console.error("Erro ao enviar redefinição:", error);
    mostrarMensagemFuncionario(`Erro ao enviar redefinição: ${mensagemErroFirebase(error)}`, "erro");
  }
}

formFuncionario.addEventListener("submit", salvarFuncionario);

btnCancelarEdicaoFuncionario.addEventListener("click", limparFormularioFuncionario);

listaFuncionarios.addEventListener("click", async (evento) => {
  const botao = evento.target.closest("button[data-acao]");
  if (!botao) return;

  const acao = botao.dataset.acao;
  const email = normalizarEmail(botao.dataset.email);
  const funcionario = funcionariosCache.find((item) => item.email === email);

  if (acao === "editar" && funcionario) {
    preencherFormularioParaEditar(funcionario);
    return;
  }

  if (acao === "toggle") {
    await alternarStatusFuncionario(email);
    return;
  }

  if (acao === "reset") {
    await enviarRedefinicaoSenha(email);
  }
});

filtroBarbeiro.addEventListener("change", renderizarAdmin);

btnSair.addEventListener("click", async (e) => {
  e.preventDefault();
  await signOut(auth);
  window.location.href = "login.html";
});

limparFormularioFuncionario();
