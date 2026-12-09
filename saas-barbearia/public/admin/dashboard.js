import { collection, query, where, getDocs, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { db } from "../../firebase/config.js";
import { getTenantConfig } from "../../firebase/tenants.js";
// 🔥 CORREÇÃO: Importando a função oficial que escreve no Público e Privado
import { createAppointment } from "../../firebase/createAppointment.js";
import { horariosDoDia, intervaloDoBarbeiro } from "../../services/horarios.js";

function getParam(name) { return new URLSearchParams(window.location.search).get(name); }
const tenantId = getParam("tenant") || "tenant-demo";

// 🔥 CONFIGURAÇÕES DO SAAS PARA COBRANÇA
const MEU_WHATSAPP = "5583996675179"; 
const VALOR_MENSALIDADE = "R$ 35,00"; 
const MINHA_CHAVE_PIX = "wranclernascimento2018@gmail.com"; 

let workingHours = [];
let allAppointmentsForDay = []; 
let selectedBlockTime = null; 
let currentSnapshotUnsubscribe = null;
let servicesData = []; 
let profissionaisConfig = []; 
let agendaInterval = null;   // intervalo geral antigo (só vale para quem ainda não salvou o próprio)
let hoursByProf = {};        // 🕐 horário de cada barbeiro (semana, datas especiais e intervalo)

// 🔒 LOGIN POR BARBEIRO: cada um entra com o próprio PIN e só vê a própria agenda e o próprio financeiro
let meuId = null;            // barbeiro logado
let meuNome = "";
let pinsConfig = null;       // PINs ficam em tenantsPrivate/<barbearia> (o site do cliente não lê este documento)
let tentativasErradas = 0;
const chaveLogin = "painelLogin_" + tenantId;

initDashboard();

const btnFinanceiro = document.getElementById("btnFinanceiro");
if (btnFinanceiro) {
  btnFinanceiro.addEventListener("click", () => {
    if (!meuId) return;
    const pinDigitado = prompt(`🔒 ${meuNome}, digite o seu PIN para ver o seu financeiro:`);
    if (pinDigitado === null) return; 
    if (pinsConfig && pinsConfig[meuId] && String(pinDigitado).trim() === String(pinsConfig[meuId])) {
      sessionStorage.setItem("crachaFinanceiro", JSON.stringify({ id: meuId, pin: String(pinDigitado).trim() }));
      window.location.href = `financeiro.html?tenant=${encodeURIComponent(tenantId)}`;
    } else {
      alert("❌ PIN incorreto! Acesso negado.");
    }
  });
}

const dateInput = document.getElementById("adminDate");
const listDiv = document.getElementById("appointmentsList");
const totalHead = document.getElementById("totalAppointments");
const blockProfSelect = document.getElementById("blockProf");
const mainProfFilter = document.getElementById("mainProfFilter"); 

const manualProfSelect = document.getElementById("manualProf");
const manualServiceSelect = document.getElementById("manualService");
const manualTimeSelect = document.getElementById("manualTime");
const btnConfirmManual = document.getElementById("btnConfirmManual");
const manualClientName = document.getElementById("manualClientName");
const manualClientPhone = document.getElementById("manualClientPhone");

async function initDashboard() {
  try {
    const config = await getTenantConfig(tenantId);
    workingHours = config.workingHours || [];
    servicesData = config.services || []; 
    profissionaisConfig = config.professionals || []; 
    agendaInterval = Number(config.slotInterval) > 0 ? Number(config.slotInterval) : null;
    hoursByProf = config.hoursByProf || {};
    
    // 🔥 GATILHO DE FATURAÇÃO
    if (config.vencimento) {
      verificarFaturamento(config.vencimento);
    }

    preencherServicosManual();
  } catch(e) {
    console.error("Erro config", e);
    mostrarErroLogin("Sem conexão com o servidor. Atualize a página.");
    return;
  }

  blockProfSelect.addEventListener("change", renderBlockSlots);
  if (mainProfFilter) mainProfFilter.addEventListener("change", renderAppointmentsList);
  manualProfSelect.addEventListener("change", updateManualSlots);
  manualServiceSelect.addEventListener("change", updateManualSlots);
  manualTimeSelect.addEventListener("change", () => { btnConfirmManual.disabled = !manualTimeSelect.value; });

  await prepararLogin();
}

// ==========================================
// 🔒 LOGIN DO BARBEIRO (PIN)
// ==========================================
const lockScreen = document.getElementById("lockScreen");
const loginUserSelect = document.getElementById("loginUserSelect");
const loginPinInput = document.getElementById("loginPinInput");
const btnUnlock = document.getElementById("btnUnlock");

function mostrarErroLogin(msg) {
  const el = document.getElementById("loginError");
  if (!el) return;
  el.textContent = msg; el.style.display = "block";
}

async function carregarPins() {
  try {
    const snap = await getDoc(doc(db, "tenantsPrivate", tenantId));
    pinsConfig = snap.exists() ? (snap.data().pins || {}) : {};
  } catch (e) {
    console.error("Erro ao ler os PINs:", e);
    pinsConfig = null;
  }
  return pinsConfig;
}

async function prepararLogin() {
  loginUserSelect.innerHTML = '<option value="">Selecione o seu nome...</option>';
  profissionaisConfig.forEach(p => loginUserSelect.appendChild(new Option(p.name, p.id)));

  const pins = await carregarPins();
  if (pins === null) { mostrarErroLogin("Sem conexão com o servidor. Atualize a página."); return; }

  // login lembrado neste celular (vale até tocar em "Sair" ou o PIN ser trocado)
  let salvo = null;
  try { salvo = JSON.parse(localStorage.getItem(chaveLogin) || "null"); } catch (e) { salvo = null; }
  if (salvo && salvo.id && pins[salvo.id] && String(pins[salvo.id]) === String(salvo.pin) && profissionaisConfig.some(p => p.id === salvo.id)) {
    meuId = salvo.id;
    lockScreen.style.display = "none";
    iniciarPainel();
    return;
  }
  try { localStorage.removeItem(chaveLogin); } catch (e) {}
  lockScreen.style.display = "flex";
}

async function entrar() {
  const id = loginUserSelect.value;
  const pin = loginPinInput.value.trim();
  if (!id) return mostrarErroLogin("Selecione o seu nome.");
  if (!pin) return mostrarErroLogin("Digite o seu PIN.");
  if (pinsConfig === null) await carregarPins();
  if (pinsConfig === null) return mostrarErroLogin("Sem conexão com o servidor. Tente de novo.");
  if (!pinsConfig[id]) return mostrarErroLogin("PIN ainda não cadastrado para este barbeiro.");

  if (pin !== String(pinsConfig[id])) {
    loginPinInput.value = "";
    tentativasErradas++;
    if (tentativasErradas >= 5) {
      tentativasErradas = 0;
      btnUnlock.disabled = true;
      mostrarErroLogin("Muitas tentativas. Aguarde 30 segundos.");
      setTimeout(() => { btnUnlock.disabled = false; mostrarErroLogin(""); document.getElementById("loginError").style.display = "none"; }, 30000);
      return;
    }
    return mostrarErroLogin("PIN incorreto!");
  }

  tentativasErradas = 0;
  try { localStorage.setItem(chaveLogin, JSON.stringify({ id, pin })); } catch (e) {}
  meuId = id;
  loginPinInput.value = "";
  document.getElementById("loginError").style.display = "none";
  lockScreen.style.display = "none";
  iniciarPainel();
}

if (btnUnlock) btnUnlock.addEventListener("click", entrar);
if (loginPinInput) loginPinInput.addEventListener("keydown", (e) => { if (e.key === "Enter") entrar(); });

const btnSair = document.getElementById("btnSair");
if (btnSair) {
  btnSair.addEventListener("click", () => {
    if (!confirm("Sair do painel neste aparelho?")) return;
    try { localStorage.removeItem(chaveLogin); } catch (e) {}
    sessionStorage.removeItem("crachaFinanceiro");
    window.location.reload();
  });
}

// Depois do login: o painel mostra só o barbeiro logado
function iniciarPainel() {
  const eu = profissionaisConfig.find(p => p.id === meuId);
  meuNome = eu ? eu.name : meuId;

  const tag = document.getElementById("tagUsuario");
  if (tag) tag.textContent = `Olá, ${meuNome}`;
  if (btnSair) btnSair.style.display = "inline-block";

  [blockProfSelect, manualProfSelect].forEach(sel => {
    sel.innerHTML = "";
    sel.appendChild(new Option(meuNome, meuId));
    sel.value = meuId;
  });
  if (mainProfFilter) {
    mainProfFilter.innerHTML = "";
    mainProfFilter.appendChild(new Option(meuNome, meuId));
    mainProfFilter.value = meuId;
    mainProfFilter.style.display = "none";
  }

  renderConfigPanel();
  renderAdminDateCards();
}

// Lista de serviços do "Novo Agendamento" (refeita quando o gestor edita um serviço)
function preencherServicosManual() {
  const atual = manualServiceSelect.value;
  manualServiceSelect.innerHTML = '<option value="">Selecione o Serviço...</option>';
  servicesData.filter(s => Number(s.duration) > 0).forEach(s => {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = `${s.name} (${s.duration} min) - R$${s.price}`;
    manualServiceSelect.appendChild(opt);
  });
  if (atual && servicesData.some(s => s.id === atual)) manualServiceSelect.value = atual;
}

function verificarFaturamento(vencimentoStr) {
  const hoje = new Date(); 
  hoje.setHours(0, 0, 0, 0); 
  const partesData = vencimentoStr.split('/');
  const dataVencimento = new Date(partesData[2], partesData[1] - 1, partesData[0]);
  const diffTime = dataVencimento.getTime() - hoje.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  const billingModal = document.getElementById("billingModal");
  const billingTitle = document.getElementById("billingTitle");
  const billingMessage = document.getElementById("billingMessage");
  const btnLembrarDepois = document.getElementById("btnLembrarDepois");
  const btnPagarAgora = document.getElementById("btnPagarAgora");

  if(document.getElementById("pixValorDisplay")) document.getElementById("pixValorDisplay").textContent = VALOR_MENSALIDADE;
  if(document.getElementById("pixKeyInput")) document.getElementById("pixKeyInput").value = MINHA_CHAVE_PIX;

  if(btnPagarAgora) {
    btnPagarAgora.onclick = () => {
      document.getElementById("billingState1").style.display = "none";
      document.getElementById("billingState2").style.display = "block";
      billingTitle.textContent = "Pagamento via PIX"; 
      billingTitle.style.color = "#E2E8F0";
      document.getElementById("billingIcon").textContent = "💳"; 
      document.querySelector("#billingModal .premium-sheet").style.borderColor = "#E2E8F0";
    };
  }

  const btnCopyPix = document.getElementById("btnCopyPix");
  if(btnCopyPix) {
    btnCopyPix.onclick = () => {
      const pixInput = document.getElementById("pixKeyInput");
      pixInput.select(); 
      pixInput.setSelectionRange(0, 99999); 
      navigator.clipboard.writeText(pixInput.value).then(() => {
        btnCopyPix.textContent = "Copiado! ✅"; 
        btnCopyPix.style.background = "#4CAF50"; 
        btnCopyPix.style.borderColor = "#4CAF50";
        setTimeout(() => { 
          btnCopyPix.textContent = "Copiar"; 
          btnCopyPix.style.background = "#333"; 
          btnCopyPix.style.borderColor = "#444"; 
        }, 5000);
      });
    };
  }

  const btnEnviarComprovante = document.getElementById("btnEnviarComprovante");
  if(btnEnviarComprovante) {
    btnEnviarComprovante.onclick = () => {
      const msg = `Olá Wrancler! Já efetuei o PIX de ${VALOR_MENSALIDADE}. Segue o comprovativo de renovação da barbearia *${tenantId}*.`;
      window.open(`https://api.whatsapp.com/send?phone=${MEU_WHATSAPP}&text=${encodeURIComponent(msg)}`, '_blank');
    };
  }

  if(btnLembrarDepois) {
    btnLembrarDepois.onclick = () => {
      sessionStorage.setItem("billingDismissed", "true");
      billingModal.classList.remove("is-open");
    };
  }

  if (diffDays < 0) {
    billingTitle.textContent = "Sistema Suspenso"; 
    billingTitle.style.color = "#ff5555"; 
    document.getElementById("billingIcon").textContent = "🔒";
    document.querySelector("#billingModal .premium-sheet").style.borderColor = "#ff5555";
    billingMessage.textContent = `A sua licença expirou há ${Math.abs(diffDays)} dias. Efetue o pagamento de ${VALOR_MENSALIDADE} para reativar o acesso.`;
    if(btnLembrarDepois) btnLembrarDepois.style.display = "none"; 
    setTimeout(() => { billingModal.classList.add("is-open"); }, 5000); 
  } 
  else if (diffDays <= 5) {
    if (sessionStorage.getItem("billingDismissed") !== "true") {
      billingTitle.textContent = "Renovação Próxima"; 
      document.getElementById("billingIcon").textContent = "⚠️";
      if (diffDays === 0) billingMessage.textContent = `A licença do sistema vence HOJE!`;
      else billingMessage.textContent = `A sua licença do sistema vence em ${diffDays} dia(s).`;
      setTimeout(() => { billingModal.classList.add("is-open"); }, 5000); 
    }
  }
}

const configSection = document.getElementById("configSection");
const agendaSection = document.getElementById("agendaSection");
const listaSection = document.getElementById("listaSection");
const btnConfig = document.getElementById("btnConfig");

btnConfig.addEventListener("click", () => {
  agendaSection.style.display = "none";
  listaSection.style.display = "none";
  configSection.style.display = "block";
});

document.getElementById("btnCloseConfig").addEventListener("click", () => {
  configSection.style.display = "none";
  agendaSection.style.display = "block";
  listaSection.style.display = "block";
});

function renderConfigPanel() {
  const servicesList = document.getElementById("configServicesList");
  const teamList = document.getElementById("configTeamList");
  servicesList.innerHTML = ""; teamList.innerHTML = "";

  renderMeusHorarios(servicesList);

  // 🔒 só o barbeiro logado (um não vê os dados do outro)
  teamList.innerHTML = `
    <div class="config-list-item">
      <div><strong>${esc(meuNome)}</strong><br><span>👑 Gestor/Barbeiro • só você vê sua agenda e seu financeiro</span></div>
      <button id="btnTrocarPin" style="background:transparent; border:1px solid #444; color:#E2E8F0; border-radius:8px; padding:6px 10px; cursor:pointer; font-size:12px;">🔑 Trocar PIN</button>
    </div>`;
  document.getElementById("btnTrocarPin").addEventListener("click", trocarMeuPin);

  servicesData.forEach((s, index) => {
    servicesList.innerHTML += `
      <div class="config-list-item">
        <div style="display:flex; align-items:center; gap:12px;">
            ${s.image ? `<img src="${s.image}" style="width:36px; height:36px; border-radius:8px; object-fit:cover;">` : ''}
            <div><strong>${s.name}</strong><br><span>${s.duration} min • R$ ${s.price}</span></div>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <button class="btnEditarServico" data-index="${index}" title="Alterar valor e duração" style="background:transparent; border:1px solid #444; color:#E2E8F0; border-radius:8px; padding:6px 10px; cursor:pointer; font-size:12px;">✏️ Editar</button>
          <button class="btnRemoverServico" data-index="${index}" style="background:transparent; border:none; color:#ff5555; cursor:pointer; font-size:18px;">❌</button>
        </div>
      </div>`;
  });

  // 🔥 EDITAR VALOR E DURAÇÃO de um serviço (ex.: corte de 1 hora)
  document.querySelectorAll(".btnEditarServico").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const index = Number(e.currentTarget.getAttribute("data-index"));
      const s = servicesData[index];
      if (!s) return;

      const precoResp = prompt(`Valor de "${s.name}" (R$):`, s.price);
      if (precoResp === null) return;
      const precoTxt = String(precoResp).trim().replace(",", ".");
      const preco = Number(precoTxt);
      if (precoTxt === "" || !isFinite(preco) || preco < 0) return alert("Valor inválido. Digite só números, ex.: 35 ou 35,50.");

      const durResp = prompt(`Duração de "${s.name}" em minutos:\n(ex.: 60 = 1 hora)`, s.duration);
      if (durResp === null) return;
      const dur = Number(String(durResp).trim());
      if (!Number.isInteger(dur) || dur < 5 || dur > 480) return alert("Duração inválida. Use minutos inteiros, ex.: 30, 45 ou 60.");

      if (preco === Number(s.price) && dur === Number(s.duration)) return;

      const antes = { price: s.price, duration: s.duration };
      s.price = preco; s.duration = dur;
      const ok = await salvarConfiguracoes(false);
      if (!ok) { s.price = antes.price; s.duration = antes.duration; renderConfigPanel(); return; }

      preencherServicosManual(); updateManualSlots();
      alert(`✅ "${s.name}" atualizado: R$ ${preco.toFixed(2).replace(".", ",")} • ${dur} min`);
    });
  });

  document.querySelectorAll(".btnRemoverServico").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      if(!confirm("Remover este serviço do site?")) return;
      const index = Number(e.currentTarget.getAttribute("data-index"));
      const removido = servicesData.splice(index, 1);
      const ok = await salvarConfiguracoes(true);
      if (!ok) { servicesData.splice(index, 0, ...removido); renderConfigPanel(); return; }
      preencherServicosManual(); updateManualSlots();
    });
  });
}

// ==========================================
// 🔑 TROCAR O PRÓPRIO PIN
// ==========================================
async function trocarMeuPin() {
  const atual = prompt("Digite o seu PIN atual:");
  if (atual === null) return;
  if (!pinsConfig || String(atual).trim() !== String(pinsConfig[meuId])) return alert("❌ PIN atual incorreto.");
  const novo = prompt("Digite o novo PIN (de 4 a 6 números):");
  if (novo === null) return;
  const novoPin = String(novo).trim();
  if (!/^\d{4,6}$/.test(novoPin)) return alert("O PIN precisa ter de 4 a 6 números.");
  const repetido = prompt("Repita o novo PIN:");
  if (repetido === null) return;
  if (String(repetido).trim() !== novoPin) return alert("Os PINs não conferem. Nada foi alterado.");
  try {
    await setDoc(doc(db, "tenantsPrivate", tenantId), { pins: { [meuId]: novoPin } }, { merge: true });
    pinsConfig[meuId] = novoPin;
    try { localStorage.setItem(chaveLogin, JSON.stringify({ id: meuId, pin: novoPin })); } catch (e) {}
    alert("✅ PIN alterado! Nos outros aparelhos, entre de novo com o PIN novo.");
  } catch (e) {
    console.error(e);
    alert("❌ Não foi possível gravar. Verifique a internet e tente de novo.");
  }
}

// ==========================================
// 🕐 MEUS HORÁRIOS (cada barbeiro define o seu)
// ==========================================
const NOMES_DIAS = { 1: "Segunda", 2: "Terça", 3: "Quarta", 4: "Quinta", 5: "Sexta", 6: "Sábado", 0: "Domingo" };
const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0];
const OPCOES_INTERVALO = [15, 20, 30, 40, 45, 60, 90, 120];

function hojeIso() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
}
function paraMin(hhmm) { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; }

// ["09:00-12:00","14:00-19:00"] -> { abre:"09:00", fecha:"19:00", pausa:true, pausaIni:"12:00", pausaFim:"14:00" }
function periodosParaForm(periodos) {
  if (!Array.isArray(periodos) || !periodos.length) return null;
  const p = periodos.map(x => x.split("-"));
  const f = { abre: p[0][0], fecha: p[p.length - 1][1], pausa: false, pausaIni: "12:00", pausaFim: "14:00" };
  if (p.length > 1) { f.pausa = true; f.pausaIni = p[0][1]; f.pausaFim = p[1][0]; }
  return f;
}

// lê um bloco "Abre / Fecha / Pausa" e devolve os períodos, ou { erro }
function lerTurnos(box, rotulo) {
  const abre = box.querySelector(".hr-abre").value;
  const fecha = box.querySelector(".hr-fecha").value;
  const temPausa = box.querySelector(".hr-pausa").checked;
  const pIni = box.querySelector(".hr-pausa-ini").value;
  const pFim = box.querySelector(".hr-pausa-fim").value;
  if (!abre || !fecha) return { erro: `${rotulo}: preencha o horário que abre e o que fecha.` };
  if (paraMin(abre) >= paraMin(fecha)) return { erro: `${rotulo}: o horário de fechar precisa ser depois do de abrir.` };
  if (!temPausa) return { periodos: [`${abre}-${fecha}`] };
  if (!pIni || !pFim) return { erro: `${rotulo}: preencha o início e o fim da pausa (ou desmarque a pausa).` };
  if (!(paraMin(abre) < paraMin(pIni) && paraMin(pIni) < paraMin(pFim) && paraMin(pFim) < paraMin(fecha))) {
    return { erro: `${rotulo}: a pausa precisa ficar entre a abertura e o fechamento.` };
  }
  return { periodos: [`${abre}-${pIni}`, `${pFim}-${fecha}`] };
}

function htmlTurnos(f) {
  const v = f || { abre: "09:00", fecha: "19:00", pausa: true, pausaIni: "12:00", pausaFim: "14:00" };
  return `
    <div class="hr-linha"><label>Abre<input type="time" class="premium-input hr-abre" value="${v.abre}"></label><label>Fecha<input type="time" class="premium-input hr-fecha" value="${v.fecha}"></label></div>
    <label class="hr-check"><input type="checkbox" class="hr-pausa" ${v.pausa ? "checked" : ""}> Pausa (almoço)</label>
    <div class="hr-linha hr-linha-pausa" style="display:${v.pausa ? "grid" : "none"};"><label>Pausa de<input type="time" class="premium-input hr-pausa-ini" value="${v.pausaIni}"></label><label>até<input type="time" class="premium-input hr-pausa-fim" value="${v.pausaFim}"></label></div>`;
}

function ligarPausa(box) {
  const chk = box.querySelector(".hr-pausa");
  chk.addEventListener("change", () => { box.querySelector(".hr-linha-pausa").style.display = chk.checked ? "grid" : "none"; });
}

function renderMeusHorarios(servicesList) {
  let box = document.getElementById("configHorariosBox");
  if (!box) {
    const cardServicos = servicesList.closest(".premium-card");
    box = document.createElement("div");
    box.id = "configHorariosBox";
    box.className = "premium-card";
    cardServicos.parentNode.insertBefore(box, cardServicos);
  }
  const meu = hoursByProf[meuId] || {};
  const intervaloAtual = intervaloDoBarbeiro(hoursByProf, meuId, agendaInterval) || 0;

  let dias = "";
  ORDEM_DIAS.forEach(dia => {
    // sem horário salvo ainda: mostra o horário que vale hoje para este dia
    const periodos = meu.week && Array.isArray(meu.week[dia]) ? meu.week[dia] : (Array.isArray(workingHours) ? workingHours : []);
    const f = periodosParaForm(periodos);
    dias += `
      <div class="hr-dia" data-dia="${dia}">
        <label class="hr-check hr-titulo"><input type="checkbox" class="hr-aberto" ${f ? "checked" : ""}> <strong>${NOMES_DIAS[dia]}</strong> <span class="hr-status">${f ? "Aberto" : "Fechado"}</span></label>
        <div class="hr-turnos" style="display:${f ? "block" : "none"};">${htmlTurnos(f)}</div>
      </div>`;
  });

  const opcoes = [`<option value="0">Seguir a duração de cada serviço</option>`]
    .concat(OPCOES_INTERVALO.map(n => `<option value="${n}">De ${n} em ${n} min${n === 60 ? " (1 hora)" : ""}</option>`));
  if (intervaloAtual && !OPCOES_INTERVALO.includes(intervaloAtual)) opcoes.push(`<option value="${intervaloAtual}">De ${intervaloAtual} em ${intervaloAtual} min</option>`);

  box.innerHTML = `
    <h3>🕐 Meus horários — ${esc(meuNome)}</h3>
    <p class="hr-ajuda">Só você vê e muda estes horários. Eles valem para o site do cliente e para o seu painel.</p>
    <label class="hr-rotulo">Os horários começam de quanto em quanto tempo?</label>
    <select id="hrIntervalo" class="premium-input">${opcoes.join("")}</select>
    <div id="hrSemana">${dias}</div>
    <button id="btnSalvarHorarios" class="premium-btn-main">Salvar meus horários</button>

    <h3 style="margin-top: 28px;">📅 Datas especiais</h3>
    <p class="hr-ajuda">Para abrir um dia de folga, mudar o horário de um dia (ex.: véspera de Natal) ou fechar uma data inteira.</p>
    <div class="hr-dia" id="hrNovaData">
      <input type="date" id="hrData" class="premium-input" min="${hojeIso()}">
      <select id="hrDataTipo" class="premium-input" style="margin-top: 8px;">
        <option value="fechado">🚫 Fechado o dia todo</option>
        <option value="aberto">✅ Horário especial</option>
      </select>
      <div id="hrDataTurnos" class="hr-turnos" style="display:none; margin-top: 8px;">${htmlTurnos(null)}</div>
      <button id="btnAddData" class="premium-btn-secondary">+ Adicionar data especial</button>
    </div>
    <div id="hrDatasLista"></div>`;

  document.getElementById("hrIntervalo").value = String(intervaloAtual);

  box.querySelectorAll("#hrSemana .hr-dia").forEach(diaBox => {
    const chk = diaBox.querySelector(".hr-aberto");
    chk.addEventListener("change", () => {
      diaBox.querySelector(".hr-turnos").style.display = chk.checked ? "block" : "none";
      diaBox.querySelector(".hr-status").textContent = chk.checked ? "Aberto" : "Fechado";
    });
    ligarPausa(diaBox);
  });
  ligarPausa(document.getElementById("hrDataTurnos"));
  document.getElementById("hrDataTipo").addEventListener("change", (e) => {
    document.getElementById("hrDataTurnos").style.display = e.target.value === "aberto" ? "block" : "none";
  });
  document.getElementById("btnSalvarHorarios").addEventListener("click", salvarMeusHorarios);
  document.getElementById("btnAddData").addEventListener("click", adicionarDataEspecial);
  renderDatasEspeciais();
}

function renderDatasEspeciais() {
  const lista = document.getElementById("hrDatasLista");
  if (!lista) return;
  const datas = (hoursByProf[meuId] && hoursByProf[meuId].dates) || {};
  const hoje = hojeIso();
  const chaves = Object.keys(datas).filter(d => d >= hoje).sort();
  if (!chaves.length) { lista.innerHTML = "<p class='hr-ajuda' style='margin-top: 12px;'>Nenhuma data especial marcada.</p>"; return; }
  const sem = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  lista.innerHTML = chaves.map(d => {
    const per = datas[d];
    const txt = per.length ? per.map(p => p.replace("-", "–")).join(" e ") : "Fechado";
    const dia = sem[new Date(d + "T12:00:00").getDay()];
    return `
      <div class="config-list-item" style="margin-top: 8px;">
        <div><strong>${d.split("-").reverse().join("/")} (${dia})</strong><br><span>${per.length ? "✅ " : "🚫 "}${txt}</span></div>
        <button class="btnRemoverData" data-data="${d}" style="background:transparent; border:none; color:#ff5555; cursor:pointer; font-size:18px;">❌</button>
      </div>`;
  }).join("");
  lista.querySelectorAll(".btnRemoverData").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const d = e.currentTarget.getAttribute("data-data");
      if (!confirm(`Remover a data especial ${d.split("-").reverse().join("/")}? O dia volta ao horário normal da semana.`)) return;
      const meu = copiaDoMeuHorario();
      delete meu.dates[d];
      await gravarMeuHorario(meu, "✅ Data especial removida.");
    });
  });
}

// cópia do horário salvo do barbeiro (semana, datas e intervalo), sem datas que já passaram
function copiaDoMeuHorario() {
  const atual = hoursByProf[meuId] || {};
  const hoje = hojeIso();
  const dates = {};
  Object.entries(atual.dates || {}).forEach(([d, p]) => { if (d >= hoje) dates[d] = p; });
  const copia = { dates };
  if (atual.week) copia.week = JSON.parse(JSON.stringify(atual.week));
  if (atual.interval !== undefined) copia.interval = atual.interval;
  return copia;
}

async function gravarMeuHorario(meu, mensagem) {
  try {
    // grava só o campo deste barbeiro: o horário do outro não é tocado
    await updateDoc(doc(db, "tenants", tenantId), { [`hoursByProf.${meuId}`]: meu });
    hoursByProf[meuId] = meu;
    renderConfigPanel();
    marcarDiasFechados(); renderBlockSlots(); updateManualSlots();
    alert(mensagem);
    return true;
  } catch (e) {
    console.error(e);
    alert("❌ Não foi possível gravar. Verifique a internet e tente de novo.");
    return false;
  }
}

async function salvarMeusHorarios() {
  const week = {};
  for (const diaBox of document.querySelectorAll("#hrSemana .hr-dia")) {
    const dia = diaBox.getAttribute("data-dia");
    if (!diaBox.querySelector(".hr-aberto").checked) { week[dia] = []; continue; }
    const r = lerTurnos(diaBox, NOMES_DIAS[dia]);
    if (r.erro) return alert("⚠️ " + r.erro);
    week[dia] = r.periodos;
  }
  if (ORDEM_DIAS.every(d => !week[d].length) && !confirm("Todos os dias estão marcados como fechados. Os clientes não vão conseguir agendar com você. Salvar mesmo assim?")) return;

  const meu = copiaDoMeuHorario();
  meu.week = week;
  meu.interval = Number(document.getElementById("hrIntervalo").value) || 0;
  await gravarMeuHorario(meu, "✅ Horários salvos! Já valem para o site do cliente.");
}

async function adicionarDataEspecial() {
  const data = document.getElementById("hrData").value;
  if (!data) return alert("Escolha a data.");
  if (data < hojeIso()) return alert("Escolha uma data de hoje em diante.");
  let periodos = [];
  if (document.getElementById("hrDataTipo").value === "aberto") {
    const r = lerTurnos(document.getElementById("hrDataTurnos"), "Data especial");
    if (r.erro) return alert("⚠️ " + r.erro);
    periodos = r.periodos;
  }
  const meu = copiaDoMeuHorario();
  meu.dates[data] = periodos;
  await gravarMeuHorario(meu, periodos.length
    ? `✅ ${data.split("-").reverse().join("/")} aberto: ${periodos.map(p => p.replace("-", "–")).join(" e ")}.`
    : `✅ ${data.split("-").reverse().join("/")} fechado para agendamentos.`);
}

const imageSheetOverlay = document.getElementById("imageSheetOverlay");
const sheetBtnGaleria = document.getElementById("sheetBtnGaleria");
const sheetBtnPadrao = document.getElementById("sheetBtnPadrao");
let currentNewServiceId = null;

document.getElementById("btnAddNewService").addEventListener("click", async () => {
  const nome = prompt("Nome do novo serviço (ex: Platinado):");
  if (!nome) return;
  const preco = prompt("Preço (ex: 70):");
  if (!preco) return;
  const precoNum = Number(String(preco).trim().replace(",", "."));
  if (!isFinite(precoNum) || precoNum < 0) return alert("Preço inválido. Digite só números, ex.: 70 ou 70,50.");
  const duracao = prompt("Duração em minutos (ex: 60):");
  if (!duracao) return;
  const duracaoNum = Number(String(duracao).trim());
  if (!Number.isInteger(duracaoNum) || duracaoNum < 5 || duracaoNum > 480) return alert("Duração inválida. Use minutos inteiros, ex.: 30, 45 ou 60.");

  document.getElementById("btnAddNewService").textContent = "A preparar...";

  const newId = nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, '-');
  if (!newId.replace(/-/g, "")) { document.getElementById("btnAddNewService").textContent = "+ Adicionar Novo Serviço"; return alert("Nome inválido."); }
  if (servicesData.some(s => s.id === newId)) { document.getElementById("btnAddNewService").textContent = "+ Adicionar Novo Serviço"; return alert("Já existe um serviço com esse nome. Use ✏️ Editar nele."); }
  currentNewServiceId = newId; 
  const imageUrl = "https://cdn-icons-png.flaticon.com/512/6573/6573138.png"; 

  servicesData.push({ id: newId, name: nome, price: precoNum, duration: duracaoNum, image: imageUrl });
  
  const ok = await salvarConfiguracoes(false);
  if (!ok) { servicesData = servicesData.filter(s => s.id !== newId); renderConfigPanel(); return; }
  preencherServicosManual();
  imageSheetOverlay.classList.add("is-open");
  document.getElementById("btnAddNewService").textContent = "+ Adicionar Novo Serviço";
});

sheetBtnGaleria.addEventListener("click", () => {
  const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*'; 
  input.onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    sheetBtnGaleria.textContent = "A processar..."; imageSheetOverlay.classList.remove("is-open"); 

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas'); const MAX_WIDTH = 300; const scaleSize = MAX_WIDTH / img.width;
        canvas.width = MAX_WIDTH; canvas.height = img.height * scaleSize;
        const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const base64Image = canvas.toDataURL('image/jpeg', 0.7); 
        
        const index = servicesData.findIndex(s => s.id === currentNewServiceId);
        if (index !== -1) { servicesData[index].image = base64Image; await salvarConfiguracoes(true); }
        sheetBtnGaleria.textContent = "🖼️ Escolher da Galeria";
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };
  input.click(); 
});

sheetBtnPadrao.addEventListener("click", () => {
  imageSheetOverlay.classList.remove("is-open");
});

async function salvarConfiguracoes(mostrarAlerta = true) {
  const btnAdd = document.getElementById("btnAddNewService");
  try {
    btnAdd.textContent = "A gravar...";
    await updateDoc(doc(db, "tenants", tenantId), { services: servicesData });
    if (mostrarAlerta) alert("Configurações atualizadas com sucesso!");
    btnAdd.textContent = "+ Adicionar Novo Serviço";
    renderConfigPanel(); 
    return true;
  } catch(e) {
    console.error(e);
    btnAdd.textContent = "+ Adicionar Novo Serviço";
    alert("❌ Não foi possível gravar. Verifique a internet e tente de novo.");
    return false;
  }
}

function renderAdminDateCards() {
  const dateSlider = document.getElementById("adminDateSlider");
  if (!dateSlider) return;
  dateSlider.innerHTML = "";

  const today = new Date();
  const diasSemana = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const meses = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

  for (let i = -3; i <= 14; i++) {
    const d = new Date(today); d.setDate(today.getDate() + i);
    const year = d.getFullYear(); const month = String(d.getMonth() + 1).padStart(2, '0'); const day = String(d.getDate()).padStart(2, '0');
    const isoDate = `${year}-${month}-${day}`;

    const card = document.createElement("div"); card.className = "date-card";
    card.dataset.date = isoDate;
    
    if (i === 0) { card.classList.add("is-selected"); dateInput.value = isoDate; loadAppointments(isoDate); }

    card.innerHTML = `<span class="date-card__weekday">${i === 0 ? "HOJE" : diasSemana[d.getDay()]}</span><span class="date-card__day">${String(d.getDate()).padStart(2, '0')}</span><span class="date-card__month">${meses[d.getMonth()]}</span>`;

    card.addEventListener("click", () => {
      document.querySelectorAll("#adminDateSlider .date-card").forEach(c => c.classList.remove("is-selected"));
      card.classList.add("is-selected"); dateInput.value = isoDate; loadAppointments(isoDate);
    });

    dateSlider.appendChild(card);
  }

  marcarDiasFechados();

  setTimeout(() => {
    const selected = dateSlider.querySelector('.is-selected');
    if(selected) selected.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, 100);
}

// 🕐 dias em que o barbeiro logado não atende ficam apagados no slider
function marcarDiasFechados() {
  document.querySelectorAll("#adminDateSlider .date-card").forEach(card => {
    const iso = card.dataset.date;
    if (!iso) return;
    const fechado = horariosDoDia(hoursByProf, workingHours, meuId, iso).length === 0;
    card.style.opacity = fechado ? "0.45" : "";
    card.title = fechado ? "Fechado" : "";
  });
}

function loadAppointments(dateStr) {
  listDiv.innerHTML = "<p style='color: #888; text-align: center; padding: 20px;'>A buscar horários...</p>";
  totalHead.textContent = "Aguarde...";

  if (currentSnapshotUnsubscribe) currentSnapshotUnsubscribe();

  try {
    const q = query(collection(db, "appointments"), where("tenantId", "==", tenantId), where("date", "==", dateStr));

    currentSnapshotUnsubscribe = onSnapshot(q, (snap) => {
      allAppointmentsForDay = []; 
      snap.forEach(d => allAppointmentsForDay.push({ id: d.id, ...d.data() }));

      allAppointmentsForDay = allAppointmentsForDay.filter(a => {
        if (!a || !a.startTime) return false;
        if (a.professionalId !== meuId) return false; // 🔒 cada barbeiro só vê os próprios agendamentos
        if (a.clientName === "⛔ BLOQUEIO DE AGENDA" && a.status === "cancelled") return false;
        return true;
      });
      
      allAppointmentsForDay.sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));

      renderBlockSlots(); updateManualSlots(); renderAppointmentsList(); 
    }, (error) => {
      console.error("Erro no tempo real:", error); listDiv.innerHTML = `<p style='color: #ff5555; text-align: center;'>Erro: ${error.message}</p>`;
    });
  } catch (error) { console.error("Erro:", error); }
}

// 🔥 SEGURANÇA: textos vindos do cliente nunca entram no HTML sem escapar
function esc(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function renderAppointmentsList() {
  listDiv.innerHTML = "";
  const profFiltro = mainProfFilter ? mainProfFilter.value : "todos";

  let appsToRender = allAppointmentsForDay;
  if (profFiltro !== "todos") appsToRender = allAppointmentsForDay.filter(a => a.professionalId === profFiltro);

  if (appsToRender.length === 0) {
    totalHead.textContent = "Nenhum agendamento."; listDiv.innerHTML = "<p style='color: #888; text-align: center; padding: 20px;'>Nenhum horário encontrado para este filtro.</p>"; return;
  }

  totalHead.textContent = `${appsToRender.length} agendamento(s)`;

  appsToRender.forEach(app => {
    const item = document.createElement("div"); item.className = "admin-item";

    const isCancelled = app.status === "cancelled"; const isCompleted = app.status === "completed"; const isBlock = app.clientName === "⛔ BLOQUEIO DE AGENDA";
    
    let timeColor = "#E2E8F0"; let timeText = app.startTime;

    if (isCancelled) { timeColor = "#ff5555"; timeText = `${app.startTime} (Cancelado)`; } 
    else if (isCompleted) { timeColor = "#4CAF50"; timeText = `${app.startTime} (Finalizado)`; item.style.opacity = "0.6"; item.style.borderLeft = "4px solid #4CAF50"; } 
    else if (isBlock) { timeColor = "#888888"; }

    const profIdSeguro = app.professionalId || "desconhecido"; const profName = profIdSeguro.charAt(0).toUpperCase() + profIdSeguro.slice(1);

    if (isBlock) {
      item.style.borderLeft = "4px solid #888"; item.style.opacity = "0.8";
      item.innerHTML = `
        <div class="admin-item__top"><div class="admin-item__time" style="color: ${timeColor};">${esc(timeText)} - ${esc(app.endTime || '--:--')}</div><div class="admin-item__prof">${esc(profName)}</div></div>
        <div class="admin-item__client" style="color: #ff5555; font-weight: bold;">⛔ HORÁRIO FECHADO</div>
        <div class="admin-item__service">Bloqueado manualmente pelo Admin</div>`;
    } else {
      item.innerHTML = `
        <div class="admin-item__top"><div class="admin-item__time" style="color: ${timeColor};">${esc(timeText)}</div><div class="admin-item__prof">${esc(profName)}</div></div>
        <div class="admin-item__client">${esc(app.clientName || 'Sem Nome')} <br> <span style="font-size: 0.85rem; color: #aaa;">${esc(app.clientPhone || '')}</span></div>
        <div class="admin-item__service">${esc(app.serviceName || 'Serviço')}</div>`;
    }

    const actionsDiv = document.createElement("div"); 
    actionsDiv.className = "admin-item__actions"; 
    actionsDiv.style.display = "flex"; 
    actionsDiv.style.gap = "8px";

    if (isCompleted) {
      actionsDiv.innerHTML = `<span style="color: #4CAF50; font-weight: bold; font-size: 14px; padding: 8px 0;">✅ Serviço Finalizado</span>`;
    } else if (isCancelled) {
      let buttonsHTML = `<button class="btn-admin btn-admin--cancel" style="background: #ff3333; color: white; flex: 1;" onclick="excluirApp('${app.id}', this)">🗑️ Excluir da Tela</button>`;
      actionsDiv.innerHTML = buttonsHTML;
    } else {
      let buttonsHTML = "";
      if (!isBlock) {
        buttonsHTML += `<button class="btn-admin" style="background: #4CAF50; color: white; flex: 1;" onclick="finalizarApp('${app.id}', this)">✅ Finalizar</button>`;
        if (app.clientPhone && app.clientPhone.replace(/\D/g, '').length >= 10) {
          buttonsHTML += `<button class="btn-admin" style="background: rgba(37, 211, 102, 0.1); color: #25D366; border: 1px solid #25D366; flex: 1;" onclick="lembrarAppPorId('${app.id}')">🔔 Lembrar</button>`;
        }
      }
      buttonsHTML += `<button class="btn-admin btn-admin--cancel" style="flex: 1;" onclick="cancelarApp('${app.id}', ${isBlock}, this)">${isBlock ? 'Desbloquear Horário' : 'Cancelar'}</button>`;
      actionsDiv.innerHTML = buttonsHTML;
    }
    
    item.appendChild(actionsDiv); 
    listDiv.appendChild(item);
  });
}

// 🔥 CORREÇÃO: Limpa as travas do Public quando o Admin cancela ou exclui da tela
async function limparTravasDoAgendamento(appointmentId) {
  try {
    const lockQuery = query(collection(db, "slotLocks"), where("appointmentId", "==", appointmentId));
    const lockSnapshot = await getDocs(lockQuery);
    await Promise.all(lockSnapshot.docs.map(documento => deleteDoc(doc(db, "slotLocks", documento.id))));

    const publicQuery = query(collection(db, "appointmentsPublic"), where("appointmentId", "==", appointmentId));
    const publicSnapshot = await getDocs(publicQuery);
    await Promise.all(publicSnapshot.docs.map(documento => deleteDoc(doc(db, "appointmentsPublic", documento.id))));
  } catch (error) {
    console.error("Erro ao limpar travas do Firebase:", error);
  }
}

// 🔥 Se a gravação falhar (sem internet, limite do servidor), avisa e destrava o botão
function falhaNaAcao(btn, textoOriginal, erro) {
  console.error(erro);
  alert("❌ Não foi possível concluir. Verifique a internet e tente de novo.");
  btn.textContent = textoOriginal; btn.disabled = false;
}

window.excluirApp = async (id, btn) => { 
  const textoOriginal = btn.textContent;
  btn.textContent = "A apagar..."; btn.disabled = true;
  try {
    await deleteDoc(doc(db, "appointments", id));
    await limparTravasDoAgendamento(id); // Limpa o lado público
  } catch (e) { falhaNaAcao(btn, textoOriginal, e); }
};

window.finalizarApp = async (id, btn) => { 
  const textoOriginal = btn.textContent;
  btn.textContent = "Aguarde..."; btn.disabled = true;
  try {
    await updateDoc(doc(db, "appointments", id), { status: "completed" });
    await limparTravasDoAgendamento(id); // Limpa as travas para segurança
  } catch (e) { falhaNaAcao(btn, textoOriginal, e); }
};

window.cancelarApp = async (id, isBlock, btn) => { 
  const textoOriginal = btn.textContent;
  btn.textContent = "Aguarde..."; btn.disabled = true;
  try {
    await updateDoc(doc(db, "appointments", id), { status: "cancelled" });
    await limparTravasDoAgendamento(id); // Libera o horário para os clientes na hora!
  } catch (e) { falhaNaAcao(btn, textoOriginal, e); }
};

// Busca os dados pelo id do agendamento (nome com apóstrofo não quebra mais o botão)
window.lembrarAppPorId = (id) => {
  const a = allAppointmentsForDay.find(x => x.id === id);
  if (!a) return;
  window.lembrarApp(a.clientName || "", a.serviceName || "", a.date, a.startTime, a.clientPhone || "");
};

// "amanhã (dd/mm)" só quando for mesmo amanhã; senão "no dia dd/mm"
function rotuloDia(dataIso, dataFormatada) {
  const amanha = new Date(); amanha.setDate(amanha.getDate() + 1);
  const amanhaStr = `${amanha.getFullYear()}-${String(amanha.getMonth() + 1).padStart(2, '0')}-${String(amanha.getDate()).padStart(2, '0')}`;
  return dataIso === amanhaStr ? `amanhã (${dataFormatada})` : `no dia ${dataFormatada}`;
}

window.lembrarApp = (nome, servico, data, hora, telefone) => {
    let phoneLimpo = telefone.replace(/\D/g, '');
    if (phoneLimpo.length <= 11) phoneLimpo = "55" + phoneLimpo;
    const dataFormatada = data.split("-").reverse().join("/");
    let msg = ''; const hoje = new Date(); const dataHojeStr = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    if (data === dataHojeStr) { msg = `Olá *${nome}*! Passando para confirmar o seu horário de *${servico}* HOJE às *${hora}*. Tudo certo? 👍`; } 
    else { msg = `Olá *${nome}*! Passando para lembrar do seu horário de *${servico}* ${rotuloDia(data, dataFormatada)} às *${hora}*. Confirmado? 👍`; }
    window.open(`https://api.whatsapp.com/send?phone=${phoneLimpo}&text=${encodeURIComponent(msg)}`, '_blank');
};

function generateDynamicSlots(workHours, apps, durationMinutes = 30, stepMinutes = durationMinutes) {
  const slots = [];
  if (!workHours || !Array.isArray(workHours)) return slots;
  durationMinutes = Number(durationMinutes); stepMinutes = Number(stepMinutes);
  if (!(durationMinutes > 0) || !(stepMinutes > 0)) return slots; // 🔥 evita travar com duração/intervalo inválido

  const occupied = apps.map(app => {
    if (!app || !app.startTime) return null;
    let end = app.endTime;
    if (!end) { 
      try {
        const [h, m] = String(app.startTime).split(":").map(Number); const t = h * 60 + m + 40;
        end = `${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;
      } catch(e) { end = "23:59"; }
    }
    return { start: String(app.startTime), end: String(end) };
  }).filter(Boolean);

  const saltoDaAgenda = stepMinutes; // 🔥 antes era fixo em 40 min; agora segue o intervalo da agenda

  workHours.forEach(period => {
    if (!period || typeof period !== "string" || !period.includes("-")) return;
    const parts = period.split("-"); if (parts.length < 2) return;
    
    let [currH, currM] = parts[0].split(":").map(Number); const [endH, endM] = parts[1].split(":").map(Number);
    let currentTotal = currH * 60 + currM; const endTotal = endH * 60 + endM;

    while (currentTotal + durationMinutes <= endTotal) {
      const slotTime = `${String(Math.floor(currentTotal/60)).padStart(2,"0")}:${String(currentTotal%60).padStart(2,"0")}`;
      const slotEndTotal = currentTotal + durationMinutes;

      let hasCollision = false;
      for (let occ of occupied) {
        try {
          const [oSh, oSm] = occ.start.split(":").map(Number); const [oEh, oEm] = occ.end.split(":").map(Number);
          const occStart = oSh * 60 + oSm; const occEnd = oEh * 60 + oEm;
          if (currentTotal < occEnd && slotEndTotal > occStart) { hasCollision = true; break; }
        } catch(e) { } 
      }
      if (!hasCollision) slots.push(slotTime);
      currentTotal += saltoDaAgenda; 
    }
  });
  return slots;
}

function updateManualSlots() {
  const profId = manualProfSelect.value; const serviceId = manualServiceSelect.value; const dateStr = dateInput.value;
  manualTimeSelect.innerHTML = '<option value="">Selecione o Horário...</option>'; manualTimeSelect.disabled = true; btnConfirmManual.disabled = true;

  if (!profId || !serviceId) return;
  const service = servicesData.find(s => s.id === serviceId); if (!service) return;
  const periodosDoDia = horariosDoDia(hoursByProf, workingHours, profId, dateStr);
  if (!periodosDoDia.length) { manualTimeSelect.innerHTML = '<option value="">Fechado neste dia</option>'; return; }

  const profAppointments = allAppointmentsForDay.filter(a => a.professionalId === profId && a.status !== "cancelled");
  const duracaoServico = Number(service.duration);
  let slots = generateDynamicSlots(periodosDoDia, profAppointments, duracaoServico, intervaloDoBarbeiro(hoursByProf, profId, agendaInterval) || duracaoServico);

  const now = new Date(); const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (dateStr === todayStr) {
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    slots = slots.filter(time => { if (!time) return false; const parts = time.split(":"); return (Number(parts[0]) * 60 + Number(parts[1])) > currentMinutes; });
  }

  if (slots.length === 0) { manualTimeSelect.innerHTML = '<option value="">Sem horários livres</option>'; return; }
  slots.forEach(time => { const opt = document.createElement("option"); opt.value = time; opt.textContent = time; manualTimeSelect.appendChild(opt); });
  manualTimeSelect.disabled = false;
}

btnConfirmManual.addEventListener("click", async () => {
  const clientName = manualClientName.value.trim() || "Cliente Balcão"; const clientPhone = manualClientPhone.value.trim().replace(/[^\d]/g, "") || "";
  const profId = manualProfSelect.value; const serviceId = manualServiceSelect.value; const time = manualTimeSelect.value; const dateStr = dateInput.value;

  if (!profId || !serviceId || !time) return alert("Preencha Barbeiro, Serviço e Horário.");
  const service = servicesData.find(s => s.id === serviceId);
  if (!service) return alert("Serviço não encontrado. Atualize a página.");
  btnConfirmManual.textContent = "A agendar..."; btnConfirmManual.disabled = true;

  const [h, m] = time.split(":").map(Number); const total = h * 60 + m + Number(service.duration); 
  const endH = String(Math.floor(total / 60)).padStart(2, "0"); const endM = String(total % 60).padStart(2, "0"); const endTime = `${endH}:${endM}`;

  try {
    // 🔥 CORREÇÃO: Usando createAppointment no Agendamento do Balcão
    await createAppointment({
      tenantId: tenantId, professionalId: profId, date: dateStr, startTime: time, endTime: endTime,
      clientName: clientName, clientPhone: clientPhone, serviceName: service.name, servicePrice: service.price, status: "confirmed"
    });
    manualClientName.value = ""; manualClientPhone.value = ""; manualProfSelect.value = ""; manualServiceSelect.value = ""; updateManualSlots();
    document.getElementById('secaoManual').style.display = 'none'; document.getElementById('btnToggleManual').innerHTML = '➕ Novo Agendamento (Balcão)';
  } catch (error) { console.error(error); alert(error?.message === "HORARIO_OCUPADO" ? "❌ Esse horário acabou de ser ocupado. Escolha outro." : "Erro ao criar agendamento manual."); } 
  finally { btnConfirmManual.textContent = "Confirmar Horário"; btnConfirmManual.disabled = false; }
});

document.getElementById('btnToggleManual').addEventListener('click', function() {
  const secao = document.getElementById('secaoManual');
  if (secao.style.display === 'none') { secao.style.display = 'block'; this.innerHTML = '🔼 Ocultar Formulário'; } 
  else { secao.style.display = 'none'; this.innerHTML = '➕ Novo Agendamento (Balcão)'; }
});

function renderBlockSlots() {
  const profId = blockProfSelect.value; const blockSlotsDiv = document.getElementById("blockSlots"); const btnConfirmBlock = document.getElementById("btnConfirmBlock"); const dateStr = dateInput.value;
  selectedBlockTime = null; btnConfirmBlock.disabled = true;

  if (!profId) { blockSlotsDiv.innerHTML = "<p style='color:#888; font-size:13px;'>Configurações não carregadas.</p>"; return; }
  const periodosDoDia = horariosDoDia(hoursByProf, workingHours, profId, dateStr);
  if (!periodosDoDia.length) { blockSlotsDiv.innerHTML = "<p style='color:#888; font-size:13px;'>Você não atende neste dia (fechado).</p>"; return; }

  const profAppointments = allAppointmentsForDay.filter(a => a.professionalId === profId && a.status !== "cancelled");
  const tamanhoBloqueio = intervaloDoBarbeiro(hoursByProf, profId, agendaInterval) || 30; // 🔥 bloqueia um horário inteiro da agenda
  let slots = generateDynamicSlots(periodosDoDia, profAppointments, tamanhoBloqueio, tamanhoBloqueio);

  const now = new Date(); const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (dateStr === todayStr) {
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    slots = slots.filter(time => { if (!time) return false; const parts = time.split(":"); return (Number(parts[0]) * 60 + Number(parts[1])) > currentMinutes; });
  }

  blockSlotsDiv.innerHTML = "";
  if (slots.length === 0) { blockSlotsDiv.innerHTML = "<p style='color:#888; font-size:13px;'>Sem horários livres para bloquear.</p>"; return; }

  slots.forEach(time => {
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "slot"; btn.textContent = time;
    btn.onclick = () => {
      blockSlotsDiv.querySelectorAll('button').forEach(b => b.classList.remove('selected', 'is-selected'));
      btn.classList.add('selected', 'is-selected'); selectedBlockTime = time; btnConfirmBlock.disabled = false;
    };
    blockSlotsDiv.appendChild(btn);
  });
}

const btnConfirmBlock = document.getElementById("btnConfirmBlock");
if (btnConfirmBlock) {
  btnConfirmBlock.addEventListener("click", async () => {
    const profId = blockProfSelect.value; const dateStr = dateInput.value;
    if (!selectedBlockTime) return;
    btnConfirmBlock.textContent = "A bloquear..."; btnConfirmBlock.disabled = true;
    const time = selectedBlockTime; const [h, m] = time.split(":").map(Number); const total = h * 60 + m + (intervaloDoBarbeiro(hoursByProf, profId, agendaInterval) || 30); 
    const endH = String(Math.floor(total / 60)).padStart(2, "0"); const endM = String(total % 60).padStart(2, "0"); const endTime = `${endH}:${endM}`;

    try {
      // 🔥 CORREÇÃO: Usando createAppointment no Bloqueio Manual
      await createAppointment({
        tenantId: tenantId, professionalId: profId, date: dateStr, startTime: time, endTime: endTime,
        clientName: "⛔ BLOQUEIO DE AGENDA", clientPhone: "00000000000", serviceName: "Bloqueio Manual", servicePrice: 0, status: "confirmed"
      });
    } catch (error) { console.error(error); alert("Erro ao bloquear a agenda."); } 
    finally { btnConfirmBlock.textContent = "Bloquear Selecionado"; }
  });
}

document.getElementById('btnToggleBloqueio').addEventListener('click', function() {
    const secao = document.getElementById('secaoBloqueio');
    if (secao.style.display === 'none') { secao.style.display = 'block'; this.innerHTML = '🔼 Ocultar Horários de Bloqueio'; } 
    else { secao.style.display = 'none'; this.innerHTML = '🔒 Gerenciar Horários de Bloqueio'; }
});

const btnBlockWholeDay = document.getElementById("btnBlockWholeDay");
if (btnBlockWholeDay) {
  btnBlockWholeDay.addEventListener("click", async () => {
    const profId = blockProfSelect.value; const dateStr = dateInput.value;
    if (!profId) return;

    btnBlockWholeDay.textContent = "A bloquear o dia..."; btnBlockWholeDay.disabled = true;
    try {
      // 🔥 CORREÇÃO: Usando createAppointment no Bloqueio do Dia Inteiro
      await createAppointment({
        tenantId: tenantId, professionalId: profId, date: dateStr, startTime: "00:00", endTime: "23:59",   
        clientName: "⛔ BLOQUEIO DE AGENDA", clientPhone: "00000000000", serviceName: "Dia Inteiro Fechado", servicePrice: 0, status: "confirmed"
      });
    } catch (error) { console.error(error); alert(error?.message === "HORARIO_OCUPADO" ? "Este dia já está fechado para esse barbeiro." : "Erro ao fechar o dia."); }
    finally { btnBlockWholeDay.textContent = "🛑 Fechar o Dia Inteiro"; btnBlockWholeDay.disabled = false; }
  });
}