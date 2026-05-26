const auth = window.firebaseAuth || null;
const db = window.firebaseDB || null;

const form = document.getElementById("formAgendamento");
const mensagem = document.getElementById("mensagemAgendamento");
const inputNome = document.getElementById("nome");
const inputTelefone = document.getElementById("telefone");
const selectServico = document.getElementById("servico");
const selectProfissional = document.getElementById("barbeiro");
const inputData = document.getElementById("data");
const selectHora = document.getElementById("hora");

let emailClienteLogado = null;
let profissionais = {};

// Profissional padrão. Assim a Mari aparece mesmo se o Firebase ainda não estiver configurado 100%.
const PROFISSIONAIS_PADRAO = {
  Mari: {
    nome: "Mari",
    email: "mari@salaodamari.com",
    horaInicio: "09:00",
    horaFim: "18:00",
    intervaloMinutos: 60,
    bloqueios: ["12:00"],
    diasFechados: [0],
    ativo: true,
    mostrarNoSite: true,
    cargo: "Cabeleireira",
    bio: "Cortes femininos, escovas, hidratações, coloração e cuidados para realçar a autoestima.",
    iniciais: "MA"
  }
};

const CHAVE_AGENDAMENTOS_LOCAL = "salaoMariAgendamentosLocais";

onAuthStateChanged(auth, (user) => {
  emailClienteLogado = user?.email || null;
});


function comTempoLimite(promise, milissegundos = 2500) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("Tempo esgotado ao consultar o Firebase.")), milissegundos))
  ]);
}

function mostrarMensagem(texto, tipo = "normal") {
  if (!mensagem) return;
  mensagem.textContent = texto;
  mensagem.className = "mensagem";
  if (tipo === "sucesso") mensagem.classList.add("sucesso");
  if (tipo === "erro") mensagem.classList.add("erro");
}

function doisDigitos(valor) {
  return String(valor).padStart(2, "0");
}

function obterHojeISO() {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${doisDigitos(hoje.getMonth() + 1)}-${doisDigitos(hoje.getDate())}`;
}

function definirDataMinima() {
  inputData.min = obterHojeISO();
}

function limparCampoHora() {
  selectHora.innerHTML = "";
}

function adicionarOpcaoHora(valor, texto, desabilitada = false, selecionada = false) {
  const option = document.createElement("option");
  option.value = valor;
  option.textContent = texto;
  option.disabled = desabilitada;
  option.selected = selecionada;
  selectHora.appendChild(option);
}

function iniciarCampoHora(texto = "Escolha primeiro a data e a profissional") {
  limparCampoHora();
  adicionarOpcaoHora("", texto, true, true);
}

function telefoneNormalizado(telefone) {
  return telefone.replace(/\D/g, "");
}

function dataPassada(dataSelecionada) {
  if (!dataSelecionada) return false;

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  const data = new Date(`${dataSelecionada}T00:00:00`);
  data.setHours(0, 0, 0, 0);

  return data < hoje;
}

function diaDaSemana(dataSelecionada) {
  if (!dataSelecionada) return null;
  const data = new Date(`${dataSelecionada}T00:00:00`);
  return data.getDay();
}

function horarioJaPassou(dataSelecionada, horaSelecionada) {
  if (!dataSelecionada || !horaSelecionada) return false;
  if (dataSelecionada !== obterHojeISO()) return false;

  const [hora, minuto] = horaSelecionada.split(":").map(Number);
  const horarioSelecionado = new Date();
  horarioSelecionado.setHours(hora, minuto, 0, 0);

  return horarioSelecionado <= new Date();
}

function horaParaMinutos(hora) {
  const [h, m] = String(hora || "00:00").split(":").map(Number);
  return (h * 60) + (m || 0);
}

function minutosParaHora(minutos) {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${doisDigitos(h)}:${doisDigitos(m)}`;
}

function intervaloSeguro(valor) {
  const intervalo = Number(valor || 60);
  return intervalo > 0 ? intervalo : 60;
}

function nomePadraoPorEmail(email) {
  return String(email || "Mari")
    .split("@")[0]
    .replace(/[._-]/g, " ")
    .replace(/\b\w/g, (letra) => letra.toUpperCase());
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

function escaparHTML(valor) {
  return String(valor ?? "").replace(/[&<>'"]/g, (caractere) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#039;",
    '"': "&quot;"
  }[caractere]));
}

function normalizarConfigProfissional(dados = {}) {
  const email = String(dados.email || dados.emailBarbeiro || "").trim().toLowerCase();
  const nome = String(dados.nome || dados.nomeProfissional || dados.profissional || dados.barbeiro || nomePadraoPorEmail(email)).trim();

  return {
    nome: nome || "Mari",
    email: email || "mari@salaodamari.com",
    horaInicio: dados.horaInicio || dados.inicio || "09:00",
    horaFim: dados.horaFim || dados.fim || "18:00",
    intervaloMinutos: intervaloSeguro(dados.intervaloMinutos || dados.intervalo),
    bloqueios: Array.isArray(dados.bloqueios) ? dados.bloqueios : [],
    diasFechados: Array.isArray(dados.diasFechados) ? dados.diasFechados.map(Number) : [],
    ativo: dados.ativo !== false,
    mostrarNoSite: dados.mostrarNoSite !== false,
    cargo: dados.cargo || dados.especialidade || "Profissional do salão",
    bio: dados.bio || dados.descricao || dados.especialidades || "Cortes, escovas, hidratações e cuidados de beleza.",
    iniciais: dados.iniciais || iniciaisDoNome(nome || email)
  };
}

async function carregarColecaoProfissionais(nomeColecao) {
  const profissionaisFirebase = {};

  try {
    const snapshot = await comTempoLimite(getDocs(collection(db, nomeColecao)));
    snapshot.forEach((docItem) => {
      const config = normalizarConfigProfissional(docItem.data());
      if (config.nome && config.ativo !== false) profissionaisFirebase[config.nome] = config;
    });
  } catch (error) {
    console.warn(`Não foi possível carregar a coleção ${nomeColecao}.`, error);
  }

  return profissionaisFirebase;
}

function renderizarEquipeSite() {
  const container = document.getElementById("cardsEquipe") || document.querySelector(".cards-equipe");
  if (!container) return;

  const lista = Object.values(profissionais)
    .filter((profissional) => profissional.ativo !== false && profissional.mostrarNoSite !== false)
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome)));

  if (lista.length === 0) {
    container.innerHTML = '<p class="vazio">Nenhuma profissional disponível no momento.</p>';
    return;
  }

  container.classList.toggle("cards-equipe-unica", lista.length === 1);
  container.innerHTML = lista.map((profissional) => `
    <article class="card-equipe ${lista.length === 1 ? "card-equipe-destaque" : ""}">
      <div class="foto">${escaparHTML(profissional.iniciais || iniciaisDoNome(profissional.nome))}</div>
      <h3>${escaparHTML(profissional.nome)}</h3>
      <p><strong>${escaparHTML(profissional.cargo || "Profissional do salão")}</strong></p>
      <p>${escaparHTML(profissional.bio || "Cortes, escovas, hidratações e cuidados de beleza.")}</p>
    </article>
  `).join("");
}

async function carregarProfissionais() {
  iniciarCampoHora("Carregando profissionais...");

  // Começa com a Mari para nunca ficar vazio.
  profissionais = { ...PROFISSIONAIS_PADRAO };

  const barbeirosFirebase = await carregarColecaoProfissionais("barbeiros");
  const profissionaisFirebase = await carregarColecaoProfissionais("profissionais");

  profissionais = {
    ...PROFISSIONAIS_PADRAO,
    ...barbeirosFirebase,
    ...profissionaisFirebase
  };

  preencherSelectProfissionais();
  renderizarEquipeSite();
  await atualizarHorariosDisponiveis();
}

function preencherSelectProfissionais() {
  const selecionadoAntes = selectProfissional.value;
  selectProfissional.innerHTML = '<option value="">Escolha a profissional</option>';

  Object.keys(profissionais).sort().forEach((nome) => {
    const option = document.createElement("option");
    option.value = nome;
    option.textContent = nome;
    selectProfissional.appendChild(option);
  });

  const nomes = Object.keys(profissionais);

  if (selecionadoAntes && profissionais[selecionadoAntes]) {
    selectProfissional.value = selecionadoAntes;
  } else if (nomes.length === 1) {
    selectProfissional.value = nomes[0];
  }
}

function gerarHorariosPorProfissional(nomeProfissional) {
  const config = profissionais[nomeProfissional];
  if (!config) return [];

  const inicio = horaParaMinutos(config.horaInicio);
  const fim = horaParaMinutos(config.horaFim);
  const intervalo = intervaloSeguro(config.intervaloMinutos);
  const horarios = [];

  for (let minuto = inicio; minuto + intervalo <= fim; minuto += intervalo) {
    horarios.push(minutosParaHora(minuto));
  }

  return horarios;
}

function profissionalAtendeNoDia(nomeProfissional, dataSelecionada) {
  const config = profissionais[nomeProfissional];
  const dia = diaDaSemana(dataSelecionada);
  if (!config || dia === null) return true;
  return !config.diasFechados.includes(dia);
}

function dadosValidos({ nome, telefone, servico, profissional, data, hora }) {
  return Boolean(nome && telefone && servico && profissional && data && hora);
}

function agendamentoAtivo(dados = {}) {
  const status = dados.status || "pendente";
  return Boolean(dados.hora && status !== "cancelado");
}

function lerAgendamentosLocais() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_AGENDAMENTOS_LOCAL) || "[]");
  } catch (error) {
    console.warn("Não foi possível ler agendamentos locais.", error);
    return [];
  }
}

function salvarAgendamentoLocal(agendamento) {
  const lista = lerAgendamentosLocais();
  lista.push({
    id: `local-${Date.now()}`,
    ...agendamento,
    salvoLocalmente: true
  });
  localStorage.setItem(CHAVE_AGENDAMENTOS_LOCAL, JSON.stringify(lista));
}

async function buscarHorariosOcupados(data, nomeProfissional) {
  const config = profissionais[nomeProfissional];
  const emailProfissional = String(config?.email || "").toLowerCase();
  const horariosOcupados = [];

  try {
    const q = query(
      collection(db, "agendamentos"),
      where("data", "==", data)
    );

    const snapshot = await comTempoLimite(getDocs(q));

    snapshot.forEach((docItem) => {
      const dados = docItem.data();
      const mesmoEmail = emailProfissional && String(dados.emailBarbeiro || dados.emailProfissional || "").toLowerCase() === emailProfissional;
      const mesmoNome = [dados.barbeiro, dados.profissional, dados.nomeProfissional].includes(nomeProfissional);

      if ((mesmoEmail || mesmoNome) && agendamentoAtivo(dados)) {
        horariosOcupados.push(dados.hora);
      }
    });
  } catch (error) {
    console.warn("Não consegui buscar agendamentos no Firebase. Vou mostrar os horários padrão mesmo assim.", error);
  }

  // Também considera agendamentos salvos no próprio navegador, caso o Firebase bloqueie o teste.
  lerAgendamentosLocais()
    .filter((dados) => dados.data === data)
    .forEach((dados) => {
      const mesmoEmail = emailProfissional && String(dados.emailBarbeiro || dados.emailProfissional || "").toLowerCase() === emailProfissional;
      const mesmoNome = [dados.barbeiro, dados.profissional, dados.nomeProfissional].includes(nomeProfissional);

      if ((mesmoEmail || mesmoNome) && agendamentoAtivo(dados)) {
        horariosOcupados.push(dados.hora);
      }
    });

  return [...new Set(horariosOcupados)].sort();
}

function horarioConflitaComAgendamento(horaCandidata, horariosOcupados, intervaloMinutos) {
  const inicioCandidato = horaParaMinutos(horaCandidata);
  const fimCandidato = inicioCandidato + intervaloSeguro(intervaloMinutos);

  return horariosOcupados.some((horaOcupada) => {
    const inicioOcupado = horaParaMinutos(horaOcupada);
    const fimOcupado = inicioOcupado + intervaloSeguro(intervaloMinutos);
    return inicioCandidato < fimOcupado && fimCandidato > inicioOcupado;
  });
}

function horarioBloqueadoPorPausa(horaCandidata, bloqueios = [], intervaloMinutos = 60) {
  if (!Array.isArray(bloqueios) || bloqueios.length === 0) return false;
  return horarioConflitaComAgendamento(horaCandidata, bloqueios, intervaloMinutos);
}

async function horarioDisponivel(data, hora, nomeProfissional) {
  const config = profissionais[nomeProfissional];
  if (!config) return false;

  if (dataPassada(data) || horarioJaPassou(data, hora)) return false;
  if (!profissionalAtendeNoDia(nomeProfissional, data)) return false;
  if (horarioBloqueadoPorPausa(hora, config.bloqueios, config.intervaloMinutos)) return false;

  const horariosOcupados = await buscarHorariosOcupados(data, nomeProfissional);
  return !horarioConflitaComAgendamento(hora, horariosOcupados, config.intervaloMinutos);
}

async function atualizarHorariosDisponiveis() {
  const data = inputData.value;
  const nomeProfissional = selectProfissional.value;
  const config = profissionais[nomeProfissional];

  limparCampoHora();

  if (!data || !nomeProfissional) {
    adicionarOpcaoHora("", "Escolha primeiro a data e a profissional", true, true);
    return;
  }

  adicionarOpcaoHora("", "Carregando horários disponíveis...", true, true);

  if (!config) {
    iniciarCampoHora("Profissional não encontrada");
    mostrarMensagem("Profissional não encontrada.", "erro");
    return;
  }

  if (dataPassada(data)) {
    iniciarCampoHora("Data inválida");
    mostrarMensagem("Não é possível agendar em dias passados.", "erro");
    return;
  }

  if (!profissionalAtendeNoDia(nomeProfissional, data)) {
    iniciarCampoHora("Essa profissional não atende nesse dia");
    mostrarMensagem("Essa profissional não atende nesse dia.", "erro");
    return;
  }

  const horariosBase = gerarHorariosPorProfissional(nomeProfissional);
  const horariosOcupados = await buscarHorariosOcupados(data, nomeProfissional);

  const horariosDisponiveis = horariosBase.filter((hora) => {
    if (horarioJaPassou(data, hora)) return false;
    if (horarioBloqueadoPorPausa(hora, config.bloqueios, config.intervaloMinutos)) return false;
    if (horarioConflitaComAgendamento(hora, horariosOcupados, config.intervaloMinutos)) return false;
    return true;
  });

  limparCampoHora();

  if (horariosDisponiveis.length === 0) {
    adicionarOpcaoHora("", "Nenhum horário disponível para esse dia", true, true);
  } else {
    adicionarOpcaoHora("", "Escolha um horário", true, true);
    horariosDisponiveis.forEach((hora) => adicionarOpcaoHora(hora, hora));
  }

  mostrarMensagem("");
}

async function salvarAgendamento(agendamento) {
  try {
    await addDoc(collection(db, "agendamentos"), agendamento);
    return { tipo: "firebase" };
  } catch (error) {
    console.warn("Não foi possível salvar no Firebase. Salvando localmente para teste.", error);
    salvarAgendamentoLocal(agendamento);
    return { tipo: "local", erro: error };
  }
}

inputData.addEventListener("change", atualizarHorariosDisponiveis);
inputData.addEventListener("input", atualizarHorariosDisponiveis);
selectProfissional.addEventListener("change", atualizarHorariosDisponiveis);

form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const nome = inputNome.value.trim();
  const telefone = telefoneNormalizado(inputTelefone.value.trim());
  const servico = selectServico.value;
  const profissional = selectProfissional.value;
  const data = inputData.value;
  const hora = selectHora.value;
  const configProfissional = profissionais[profissional];
  const emailProfissional = configProfissional?.email || "mari@salaodamari.com";

  if (!dadosValidos({ nome, telefone, servico, profissional, data, hora })) {
    mostrarMensagem("Preencha todos os campos.", "erro");
    return;
  }

  mostrarMensagem("Verificando horário...");

  try {
    const disponivel = await horarioDisponivel(data, hora, profissional);

    if (!disponivel) {
      mostrarMensagem("Esse horário acabou de ficar indisponível. Escolha outro.", "erro");
      await atualizarHorariosDisponiveis();
      return;
    }

    mostrarMensagem("Salvando agendamento...");

    const agendamento = {
      nome,
      telefone,
      servico,
      barbeiro: profissional,
      profissional,
      nomeProfissional: profissional,
      emailBarbeiro: emailProfissional,
      emailProfissional,
      emailCliente: emailClienteLogado,
      data,
      hora,
      intervaloMinutos: intervaloSeguro(configProfissional?.intervaloMinutos),
      status: "pendente",
      criadoEm: new Date().toISOString()
    };

    const resultado = await salvarAgendamento(agendamento);

    if (resultado.tipo === "firebase") {
      mostrarMensagem("Agendamento realizado com sucesso!", "sucesso");
    } else {
      mostrarMensagem("Agendamento salvo para teste neste navegador. Para aparecer em outro celular/PC, confira as regras do Firebase.", "sucesso");
    }

    form.reset();
    definirDataMinima();
    preencherSelectProfissionais();
    iniciarCampoHora();
  } catch (error) {
    console.error("Erro ao salvar agendamento:", error);
    mostrarMensagem(`Erro ao salvar agendamento: ${error.message}`, "erro");
  }
});

definirDataMinima();
iniciarCampoHora("Carregando profissionais...");
carregarProfissionais();
