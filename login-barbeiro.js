const auth = window.firebaseAuth || null;

const emailInput = document.getElementById("email");
const senhaInput = document.getElementById("senha");
const mensagem = document.getElementById("mensagem");
const btnLoginBarbeiro = document.getElementById("btnLoginBarbeiro");
const btnLoginAdmin = document.getElementById("btnLoginAdmin");

function mostrarMensagem(texto, tipo = "normal") {
  mensagem.textContent = texto;
  mensagem.className = "mensagem-login";
  if (tipo === "erro") mensagem.classList.add("erro");
  if (tipo === "sucesso") mensagem.classList.add("sucesso");
}

function mensagemErroFirebase(error) {
  const code = error?.code || "";

  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) {
    return "E-mail ou senha incorretos. Confira se a conta foi criada no Authentication.";
  }

  if (code.includes("operation-not-allowed")) {
    return "Ative Email/Password no Firebase Authentication.";
  }

  if (code.includes("unauthorized-domain")) {
    return "Domínio não autorizado. Teste com Live Server ou publique o site.";
  }

  if (!auth) {
    return "Firebase não carregou. Confira a internet e se os scripts do Firebase estão no HTML.";
  }

  return `Erro ao entrar: ${error?.message || "confira o e-mail e a senha."}`;
}

async function redirecionarSessaoExistente(tipoPainel) {
  const user = auth?.currentUser;
  if (!user) return false;

  mostrarMensagem("Você já está logado. Verificando permissão...");

  if (tipoPainel === "admin") {
    const podeEntrarAdmin = await usuarioEhAdmin(user);

    if (!podeEntrarAdmin) {
      mostrarMensagem("Essa conta não tem acesso ao painel admin. Use o e-mail da Mari ou cadastre esse e-mail como admin.", "erro");
      return true;
    }

    mostrarMensagem("Abrindo painel admin...", "sucesso");
    window.location.href = "painel-admin.html";
    return true;
  }

  const podeEntrarProfissional = await usuarioEhProfissional(user);

  if (!podeEntrarProfissional) {
    mostrarMensagem("Essa conta não está cadastrada como profissional do salão.", "erro");
    return true;
  }

  mostrarMensagem("Abrindo agenda da profissional...", "sucesso");
  window.location.href = "painel-barbeiro.html";
  return true;
}

async function fazerLogin(tipoPainel) {
  const email = emailInput.value.trim();
  const senha = senhaInput.value.trim();

  if (!email && !senha && auth?.currentUser) {
    await redirecionarSessaoExistente(tipoPainel);
    return;
  }

  if (!email || !senha) {
    mostrarMensagem("Preencha e-mail e senha. Se você já estava logado, clique no botão do painel sem preencher nada.", "erro");
    return;
  }

  mostrarMensagem("Entrando...");

  try {
    const credencial = await signInWithEmailAndPassword(auth, email, senha);
    const user = credencial.user;

    if (tipoPainel === "admin") {
      const podeEntrarAdmin = await usuarioEhAdmin(user);

      if (!podeEntrarAdmin) {
        await signOut(auth);
        mostrarMensagem("Acesso negado. Só a conta da Mari pode entrar no painel admin.", "erro");
        return;
      }

      mostrarMensagem("Login admin realizado! Abrindo painel...", "sucesso");
      setTimeout(() => {
        window.location.href = "painel-admin.html";
      }, 500);
      return;
    }

    const podeEntrarProfissional = await usuarioEhProfissional(user);

    if (!podeEntrarProfissional) {
      await signOut(auth);
      mostrarMensagem("Acesso negado. Essa conta não está cadastrada como profissional do salão.", "erro");
      return;
    }

    mostrarMensagem("Login realizado com sucesso! Abrindo agenda...", "sucesso");
    setTimeout(() => {
      window.location.href = "painel-barbeiro.html";
    }, 500);
  } catch (error) {
    console.error("Erro no login:", error);
    mostrarMensagem(mensagemErroFirebase(error), "erro");
  }
}

onAuthStateChanged(auth, async (user) => {
  if (!user) return;

  const admin = await usuarioEhAdmin(user);
  const profissional = await usuarioEhProfissional(user);

  if (admin) {
    mostrarMensagem(`Você já está logado como ${user.email}. Clique em “Entrar como dona/admin” para abrir o painel admin.`, "sucesso");
    return;
  }

  if (profissional) {
    mostrarMensagem(`Você já está logado como ${user.email}. Clique em “Entrar como profissional” para abrir sua agenda.`, "sucesso");
    return;
  }

  mostrarMensagem(`Você está logado como ${user.email}, mas essa conta não está cadastrada como profissional.`, "erro");
});

btnLoginBarbeiro.addEventListener("click", () => fazerLogin("profissional"));
btnLoginAdmin.addEventListener("click", () => fazerLogin("admin"));
