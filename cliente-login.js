const auth = window.firebaseAuth || null;

const email = document.getElementById("email");
const senha = document.getElementById("senha");
const msg = document.getElementById("msg");
const btnCadastro = document.getElementById("btnCadastro");
const btnLogin = document.getElementById("btnLogin");

function mostrarMensagem(texto, tipo = "normal") {
  msg.textContent = texto;
  msg.className = "mensagem-login";
  if (tipo === "erro") msg.classList.add("erro");
  if (tipo === "sucesso") msg.classList.add("sucesso");
}

function camposPreenchidos() {
  if (!email.value.trim() || !senha.value.trim()) {
    mostrarMensagem("Preencha e-mail e senha.", "erro");
    return false;
  }
  return true;
}

function mensagemErroFirebase(error, acao = "entrar") {
  const code = error?.code || "";

  if (code.includes("email-already-in-use")) return "Esse e-mail já tem conta. Clique em Entrar.";
  if (code.includes("weak-password")) return "Use uma senha com pelo menos 6 caracteres.";
  if (code.includes("invalid-email")) return "Digite um e-mail válido.";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) return "E-mail ou senha incorretos.";
  if (code.includes("operation-not-allowed")) return "Ative Email/Password no Firebase Authentication.";
  if (code.includes("unauthorized-domain")) return "Domínio não autorizado. Teste com Live Server ou publique o site.";
  if (!auth) return "Firebase não carregou. Confira a internet e os scripts do Firebase.";

  return `Erro ao ${acao}: ${error?.message || "tente novamente."}`;
}

onAuthStateChanged(auth, (user) => {
  if (!user) return;
  mostrarMensagem(`Você já está logado como ${user.email}. Abrindo sua área...`, "sucesso");
  setTimeout(() => {
    window.location.href = "cliente-dashboard.html";
  }, 400);
});

btnCadastro.addEventListener("click", async () => {
  if (!camposPreenchidos()) return;

  try {
    await createUserWithEmailAndPassword(auth, email.value.trim(), senha.value.trim());
    mostrarMensagem("Conta criada com sucesso!", "sucesso");
    window.location.href = "cliente-dashboard.html";
  } catch (error) {
    console.error("Erro ao criar conta:", error);
    mostrarMensagem(mensagemErroFirebase(error, "criar conta"), "erro");
  }
});

btnLogin.addEventListener("click", async () => {
  if (!camposPreenchidos()) return;

  try {
    await signInWithEmailAndPassword(auth, email.value.trim(), senha.value.trim());
    mostrarMensagem("Login realizado! Abrindo painel...", "sucesso");
    setTimeout(() => {
      window.location.href = "cliente-dashboard.html";
    }, 500);
  } catch (error) {
    console.error("Erro no login do cliente:", error);
    mostrarMensagem(mensagemErroFirebase(error, "entrar"), "erro");
  }
});
