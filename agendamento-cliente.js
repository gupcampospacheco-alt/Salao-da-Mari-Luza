(function iniciarAgendamentoDentroDaAreaCliente() {
  const authAgendamento = window.firebaseAuth || null;
  const dbAgendamento = window.firebaseDB || null;

  const formAgendamento = document.getElementById("formAgendamentoCliente");
  if (!formAgendamento) return;

  const inputNome = document.getElementById("clienteNomeAgendamento");
  const inputTelefone = document.getElementById("clienteTelefoneAgendamento");
  const selectServico = document.getElementById("clienteServicoAgendamento");
  const selectProfissional = document.getElementById("clienteProfissionalAgendamento");
  const inputData = document.getElementById("clienteDataAgendamento");
  const selectHora = document.getElementById("clienteHoraAgendamento");
  const mensagem = document.getElementById("mensagemAgendamentoCliente");

  const CHAVE_AGENDAMENTOS_LOCAL = "salaoMariAgendamentosLocais";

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
      mostrarNoSite: true
    }
  };

  let emailClienteLogado = null;
  let profissionais = { ...PROFISSIONAIS_PADRAO };

  function comTempoLimite(promise, milissegundos = 2500) {
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error("Tempo esgotado ao consultar o Firebase.")), milissegundos))
    ]);
  }

  function mostrarMensagem(texto, tipo = "normal") {
    if (!mensagem) return;
    mensagem.textContent = texto;
    mensagem.className = "mensagem-config";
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

  function adicionarOpcao(select, valor, texto, desabilitada = false, selecionada = false) {
    const option = document.createElement("option");
    option.value = valor;
    option.textContent = texto;
    option.disabled = desabilitada;
    option.selected = selecionada;
    select.appendChild(option);
  }

  function iniciarCampoHora(texto = "Escolha primeiro a data") {
    limparCampoHora();
    adicionarOpcao(selectHora, "", texto, true, true);
  }

  function telefoneNormalizado(telefone) {
    return String(telefone || "").replace(/\D/g, "");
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
    return new Date(`${dataSelecionada}T00:00:00`).getDay();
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
      mostrarNoSite: dados.mostrarNoSite !== false
    };
  }

  async function carregarColecaoProfissionais(nomeColecao) {
    const encontrados = {};

    try {
      const snapshot = await comTempoLimite(getDocs(collection(dbAgendamento, nomeColecao)));
      snapshot.forEach((docItem) => {
        const config = normalizarConfigProfissional(docItem.data());
        if (config.nome && config.ativo !== false) encontrados[config.nome] = config;
      });
    } catch (error) {
      console.warn(`Não foi possível carregar ${nomeColecao}. Usando Mari padrão.`, error);
    }

    return encontrados;
  }

  async function carregarProfissionais() {
    profissionais = { ...PROFISSIONAIS_PADRAO };
    iniciarCampoHora("Carregando profissionais...");

    const barbeirosFirebase = await carregarColecaoProfissionais("barbeiros");
    const profissionaisFirebase = await carregarColecaoProfissionais("profissionais");

    profissionais = {
      ...PROFISSIONAIS_PADRAO,
      ...barbeirosFirebase,
      ...profissionaisFirebase
    };

    preencherSelectProfissionais();
    await atualizarHorariosDisponiveis();
  }

  function preencherSelectProfissionais() {
    const selecionadoAntes = selectProfissional.value;
    selectProfissional.innerHTML = "";

    Object.keys(profissionais).sort().forEach((nome) => {
      adicionarOpcao(selectProfissional, nome, nome);
    });

    if (selecionadoAntes && profissionais[selecionadoAntes]) {
      selectProfissional.value = selecionadoAntes;
    } else if (profissionais.Mari) {
      selectProfissional.value = "Mari";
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
    const agendamentoLocal = {
      id: `local-${Date.now()}`,
      ...agendamento,
      salvoLocalmente: true
    };
    lista.push(agendamentoLocal);
    localStorage.setItem(CHAVE_AGENDAMENTOS_LOCAL, JSON.stringify(lista));
    window.dispatchEvent(new CustomEvent("agendamentoClienteCriado", { detail: agendamentoLocal }));
  }

  async function buscarHorariosOcupados(data, nomeProfissional) {
    const config = profissionais[nomeProfissional];
    const emailProfissional = String(config?.email || "").toLowerCase();
    const horariosOcupados = [];

    try {
      const q = query(collection(dbAgendamento, "agendamentos"), where("data", "==", data));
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
      console.warn("Não consegui buscar horários no Firebase. Vou continuar com os horários padrão.", error);
    }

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

    const ocupados = await buscarHorariosOcupados(data, nomeProfissional);
    return !horarioConflitaComAgendamento(hora, ocupados, config.intervaloMinutos);
  }

  async function atualizarHorariosDisponiveis() {
    const data = inputData.value;
    const nomeProfissional = selectProfissional.value;
    const config = profissionais[nomeProfissional];

    limparCampoHora();

    if (!data || !nomeProfissional) {
      adicionarOpcao(selectHora, "", "Escolha primeiro a data", true, true);
      return;
    }

    adicionarOpcao(selectHora, "", "Carregando horários disponíveis...", true, true);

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
      adicionarOpcao(selectHora, "", "Nenhum horário disponível para esse dia", true, true);
    } else {
      adicionarOpcao(selectHora, "", "Escolha um horário", true, true);
      horariosDisponiveis.forEach((hora) => adicionarOpcao(selectHora, hora, hora));
    }

    mostrarMensagem("");
  }

  async function salvarAgendamento(agendamento) {
    try {
      await addDoc(collection(dbAgendamento, "agendamentos"), agendamento);
      return { tipo: "firebase" };
    } catch (error) {
      console.warn("Não foi possível salvar no Firebase. Salvando localmente para teste.", error);
      salvarAgendamentoLocal(agendamento);
      return { tipo: "local", erro: error };
    }
  }

  if (authAgendamento) {
    onAuthStateChanged(authAgendamento, (user) => {
      emailClienteLogado = user?.email || null;
      if (!inputNome.value && user?.displayName) inputNome.value = user.displayName;
    });
  }

  inputData.addEventListener("change", atualizarHorariosDisponiveis);
  inputData.addEventListener("input", atualizarHorariosDisponiveis);
  selectProfissional.addEventListener("change", atualizarHorariosDisponiveis);

  formAgendamento.addEventListener("submit", async (e) => {
    e.preventDefault();

    const nome = inputNome.value.trim();
    const telefone = telefoneNormalizado(inputTelefone.value.trim());
    const servico = selectServico.value;
    const profissional = selectProfissional.value;
    const data = inputData.value;
    const hora = selectHora.value;
    const configProfissional = profissionais[profissional];
    const emailProfissional = configProfissional?.email || "mari@salaodamari.com";

    if (!nome || !telefone || !servico || !profissional || !data || !hora) {
      mostrarMensagem("Preencha todos os campos para confirmar o agendamento.", "erro");
      return;
    }

    mostrarMensagem("Verificando horário...");

    try {
      const disponivel = await horarioDisponivel(data, hora, profissional);

      if (!disponivel) {
        mostrarMensagem("Esse horário ficou indisponível. Escolha outro horário.", "erro");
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
        mostrarMensagem("Agendamento enviado com sucesso! Ele já vai aparecer em Meus agendamentos.", "sucesso");
      } else {
        mostrarMensagem("Agendamento salvo para teste neste navegador. Para aparecer em outro aparelho, confira as regras do Firebase.", "sucesso");
      }

      formAgendamento.reset();
      definirDataMinima();
      preencherSelectProfissionais();
      iniciarCampoHora();
      document.getElementById("listaCliente")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      console.error("Erro ao salvar agendamento:", error);
      mostrarMensagem(`Erro ao salvar agendamento: ${error.message}`, "erro");
    }
  });

  definirDataMinima();
  iniciarCampoHora("Carregando profissionais...");
  carregarProfissionais();
})();
