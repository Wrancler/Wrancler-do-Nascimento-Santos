import { getAuth, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { collection, query, where, getDocs, doc, getDoc, updateDoc, deleteDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { db } from "../../firebase/config.js";
import { getTenantConfig } from "../../firebase/tenants.js";
import { createAppointment } from "../../firebase/createAppointment.js";
import { generateAvailableSlots } from "../../services/slotGenerator.js"; 
import { horariosDoDia, intervaloDoBarbeiro, horarioDaLojaNoDiaDaSemana } from "../../services/horarios.js";

function getParam(name) { return new URLSearchParams(window.location.search).get(name); }

const tenantId = getParam("tenant") || "biel-do-corte";

let workingHours = [];
let closedDays = []; // 🔥 Dias da semana fechados (0=Dom, 1=Seg... 6=Sáb)
let bookingDays = 40; // 🔥 Quantos dias à frente a agenda do admin mostra (acompanha o booking)
let allAppointmentsForDay = []; 
let servicesData = []; 
let currentSnapshotUnsubscribe = null;
let profissionaisConfig = [];
let adminPinConfig = "";
let workingHoursByDay = null; // regra da barbearia por dia da semana (ex.: domingo até 12h)
let hoursByProf = {};         // 🕐 horário de cada barbeiro (o gestor define em ⚙️ Config)
let pinsPrivados = {};        // 🔒 PINs em tenantsPrivate/<barbearia> (o site do cliente não lê este documento)
let tenantVencimento = null; 

// 🔥 CORREÇÃO NAVEGAÇÃO: Usa tenantId já definido para consistência na chave
let loggedRole = localStorage.getItem("loggedRole_" + tenantId) || null;
let loggedName = localStorage.getItem("loggedName_" + tenantId) || null;

initDashboard();

document.getElementById("btnSwitchUser").addEventListener("click", () => {
  // 🔥 CORREÇÃO: Limpa localStorage ao sair
  localStorage.removeItem("loggedRole_" + tenantId);
  localStorage.removeItem("loggedName_" + tenantId);
  localStorage.removeItem("crachaFinanceiro_" + tenantId);
  window.location.reload();
});

const btnFinanceiro = document.getElementById("btnFinanceiro");
if (btnFinanceiro) {
  btnFinanceiro.addEventListener("click", () => {
    // 🔥 CORREÇÃO: localStorage persiste ao navegar e voltar
    localStorage.setItem("crachaFinanceiro_" + tenantId, adminPinConfig);
    sessionStorage.setItem("crachaFinanceiro", adminPinConfig); // mantém compatibilidade
    window.location.href = `financeiro.html?tenant=${encodeURIComponent(tenantId)}`;
  });
}

const loginUserSelect = document.getElementById("loginUserSelect");
const loginPinInput = document.getElementById("loginPinInput");
const btnUnlock = document.getElementById("btnUnlock");
const loginError = document.getElementById("loginError");
const lockScreen = document.getElementById("lockScreen");

const MEU_WHATSAPP = "5583996675179"; 
const VALOR_MENSALIDADE = "R$ 35,00"; 
const MINHA_CHAVE_PIX = "wranclernascimento2018@gmail.com"; 

async function initDashboard() {
  try {
    const config = await getTenantConfig(tenantId);
    workingHours = config.workingHours || [];
    closedDays = config.closedDays || []; // 🔥 Dias fechados
    bookingDays = Number(config.bookingDays) || 40; // 🔥 Mesmo valor que o cliente usa no booking
    servicesData = config.services || [];
    profissionaisConfig = config.professionals || [];
    workingHoursByDay = config.workingHoursByDay || null;
    hoursByProf = config.hoursByProf || {};

    // 🔒 PINs no documento separado. Os campos antigos (financePin e o pin de cada colaborador)
    // ficam só como reserva até serem apagados do documento da barbearia.
    try {
      const priv = await getDoc(doc(db, "tenantsPrivate", tenantId));
      pinsPrivados = priv.exists() ? (priv.data().pins || {}) : {};
    } catch (e) {
      console.error("Erro ao ler os PINs:", e);
      pinsPrivados = {};
    }
    adminPinConfig = String(pinsPrivados.admin || config.financePin || ""); // sem PIN cadastrado, ninguém entra como gestor (antes caía em "0000")
    
    tenantVencimento = config.vencimento || null;

    profissionaisConfig.forEach(p => {
      if (p.isOwner === true) return; 
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `✂️ Colaborador: ${p.name}`;
      loginUserSelect.appendChild(opt);
    });

    if (!loggedRole) {
      lockScreen.style.display = "flex";
    } else {
      aplicarPermissoesDeAcesso();
    }

  } catch(e) { console.error("Erro config", e); }
}

function verificarFaturamento(vencimentoStr, cargoAtual) {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0); 

  const partesData = vencimentoStr.split('/');
  const dia = partesData[0];
  const mes = partesData[1];
  const ano = partesData[2];
  const dataVencimento = new Date(ano, mes - 1, dia);
  
  const diffTime = dataVencimento.getTime() - hoje.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  const billingModal = document.getElementById("billingModal");
  const billingTitle = document.getElementById("billingTitle");
  const billingMessage = document.getElementById("billingMessage");
  const btnLembrarDepois = document.getElementById("btnLembrarDepois");
  const btnPagarAgora = document.getElementById("btnPagarAgora");

  if (cargoAtual !== "admin") {
    if (diffDays < 0) {
      billingTitle.textContent = "Sistema Suspenso";
      billingTitle.style.color = "#ff5555";
      document.getElementById("billingIcon").textContent = "🔒";
      document.querySelector(".lock-box").style.borderColor = "#ff5555";
      billingMessage.textContent = "O sistema está temporariamente indisponível. Por favor, solicite ao Gestor da barbearia que verifique a licença.";
      
      if(btnPagarAgora) btnPagarAgora.style.display = "none";
      if(btnLembrarDepois) btnLembrarDepois.style.display = "none";
      
      setTimeout(() => { billingModal.classList.add("is-open"); }, 2000);
    }
    return; 
  }

  const pixValorDisplay = document.getElementById("pixValorDisplay");
  const pixKeyInput = document.getElementById("pixKeyInput");
  
  if(pixValorDisplay) pixValorDisplay.textContent = VALOR_MENSALIDADE;
  if(pixKeyInput) pixKeyInput.value = MINHA_CHAVE_PIX;

  if(btnPagarAgora) {
    btnPagarAgora.onclick = () => {
      document.getElementById("billingState1").style.display = "none";
      document.getElementById("billingState2").style.display = "block";
      billingTitle.textContent = "Pagamento via PIX";
      billingTitle.style.color = "#e0b976";
      document.getElementById("billingIcon").textContent = "💳";
      document.querySelector(".lock-box").style.borderColor = "#e0b976";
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
      const msg = `Fala Wrancler! Já fiz o PIX de ${VALOR_MENSALIDADE}. Segue o comprovante de renovação da barbearia *${tenantId}*.`;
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
    document.querySelector(".lock-box").style.borderColor = "#ff5555";
    billingMessage.textContent = `Sua licença expirou há ${Math.abs(diffDays)} dias. Efetue o pagamento de ${VALOR_MENSALIDADE} para reativar seu acesso e a agenda dos seus clientes.`;
    if(btnLembrarDepois) btnLembrarDepois.style.display = "none"; 
    
    setTimeout(() => { billingModal.classList.add("is-open"); }, 7000);
  } 
  else if (diffDays <= 5) {
    if (sessionStorage.getItem("billingDismissed") !== "true") {
      billingTitle.textContent = "Renovação Próxima";
      document.getElementById("billingIcon").textContent = "⚠️";
      if (diffDays === 0) {
         billingMessage.textContent = `A sua licença do sistema vence HOJE! Garanta que seus clientes continuem agendando.`;
      } else {
         billingMessage.textContent = `Sua licença do sistema vence em ${diffDays} dia(s). Não deixe a sua agenda parar.`;
      }
      
      setTimeout(() => { billingModal.classList.add("is-open"); }, 7000);
    }
  }
}

btnUnlock.addEventListener("click", () => {
  const userSelecionado = loginUserSelect.value;
  const pinDigitado = loginPinInput.value;

  if (userSelecionado === "admin" && adminPinConfig && pinDigitado === adminPinConfig) {
    liberarAcesso("admin", "Gestor Geral");
  } else {
    const barbeiro = profissionaisConfig.find(p => p.id === userSelecionado);
    const pinDoBarbeiro = barbeiro ? String(pinsPrivados[barbeiro.id] || barbeiro.pin || "") : "";
    if (barbeiro && pinDoBarbeiro && pinDigitado === pinDoBarbeiro) {
      liberarAcesso(barbeiro.id, barbeiro.name);
    } else {
      registrarTentativaErrada();
    }
  }
});

// 🔒 5 PINs errados seguidos: trava o botão por 30 segundos
let tentativasErradas = 0;
function registrarTentativaErrada() {
  loginPinInput.value = "";
  tentativasErradas++;
  loginError.textContent = "PIN Incorreto!";
  loginError.style.display = "block";
  if (tentativasErradas < 5) return;
  tentativasErradas = 0;
  btnUnlock.disabled = true;
  loginError.textContent = "Muitas tentativas. Aguarde 30 segundos.";
  setTimeout(() => {
    btnUnlock.disabled = false;
    loginError.textContent = "PIN Incorreto!";
    loginError.style.display = "none";
  }, 30000);
}

function liberarAcesso(role, name) {
  // 🔥 CORREÇÃO: Salva em localStorage usando tenantId consistente
  localStorage.setItem("loggedRole_" + tenantId, role);
  localStorage.setItem("loggedName_" + tenantId, name);
  sessionStorage.setItem("loggedRole", role); // mantém compatibilidade
  sessionStorage.setItem("loggedName", name);
  loggedRole = role; loggedName = name;
  lockScreen.style.opacity = "0";
  setTimeout(() => { lockScreen.style.display = "none"; aplicarPermissoesDeAcesso(); }, 300);
}

const blockProfSelect = document.getElementById("blockProf");
const mainProfFilter = document.getElementById("mainProfFilter"); 
const manualProfSelect = document.getElementById("manualProf");
const btnConfig = document.getElementById("btnConfig");

function aplicarPermissoesDeAcesso() {
  document.getElementById("tagCargo").textContent = loggedRole === "admin" ? "Acesso Gestor" : `Acesso: ${loggedName}`;

  blockProfSelect.innerHTML = ""; manualProfSelect.innerHTML = ""; mainProfFilter.innerHTML = "";

  if (loggedRole === "admin") {
    btnFinanceiro.style.display = "block";
    btnConfig.style.display = "block";
    mainProfFilter.style.display = "block";
    
    mainProfFilter.innerHTML = '<option value="todos">Todos os Barbeiros</option>';
    manualProfSelect.innerHTML = '<option value="">Selecione o Barbeiro...</option>';
    blockProfSelect.innerHTML = '<option value="">Selecione o Barbeiro...</option>';

    profissionaisConfig.forEach(p => {
      mainProfFilter.appendChild(new Option(p.name, p.id));
      manualProfSelect.appendChild(new Option(p.name, p.id));
      blockProfSelect.appendChild(new Option(p.name, p.id));
      document.getElementById("vendaProf").appendChild(new Option(p.name, p.id));
    });

    renderConfigPanel();
  } else {
    btnFinanceiro.style.display = "none"; btnConfig.style.display = "none"; mainProfFilter.style.display = "none";
    mainProfFilter.appendChild(new Option(loggedName, loggedRole));
    manualProfSelect.appendChild(new Option(loggedName, loggedRole));
    blockProfSelect.appendChild(new Option(loggedName, loggedRole));
    document.getElementById("vendaProf").appendChild(new Option(loggedName, loggedRole));
    renderMeuHorarioColaborador(); // 🕐 o colaborador consulta o próprio horário
  }

  document.getElementById("manualService").innerHTML = '<option value="">Selecione o Serviço...</option>';
  // 🔥 OPÇÃO A: Filtra apenas serviços com horário (não produtos)
  servicesData.filter(s => s.type !== "product").forEach(s => {
    document.getElementById("manualService").appendChild(new Option(`${s.name} - R$${s.price}`, s.id));
  });

  blockProfSelect.addEventListener("change", renderBlockSlots);
  mainProfFilter.addEventListener("change", renderAppointmentsList);
  manualProfSelect.addEventListener("change", updateManualSlots);
  document.getElementById("manualService").addEventListener("change", updateManualSlots);
  document.getElementById("manualTime").addEventListener("change", () => {
    const val = document.getElementById("manualTime").value;
    const inputLivre = document.getElementById("manualTimeLivre");
    if (val === "__livre__") {
      inputLivre.style.display = "block";
      inputLivre.focus();
      document.getElementById("btnConfirmManual").disabled = false;
    } else {
      inputLivre.style.display = "none";
      document.getElementById("btnConfirmManual").disabled = !val;
    }
  });

  renderAdminDateCards();

  if (tenantVencimento) {
    verificarFaturamento(tenantVencimento, loggedRole);
  }
}

const configSection = document.getElementById("configSection");
const agendaSection = document.getElementById("agendaSection");
const listaSection = document.getElementById("listaSection");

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

  renderHorariosEquipe(); // 🕐 horários de cada barbeiro (só o gestor vê a Config)

  profissionaisConfig.forEach((p, index) => {
    const comissao = p.commission !== undefined ? p.commission : (p.isOwner ? null : 60);
    const comissaoLabel = p.isOwner
      ? `<span style="color:#4CAF50;font-size:12px;">Proprietário</span>`
      : `<span style="color:#e0b976;font-size:12px;font-weight:700;">${comissao}% comissão</span>`;

    teamList.innerHTML += `
      <div class="config-list-item">
        <div><strong>${p.name}</strong><br><span>${p.isOwner ? '👑 Gestor' : '✂️ Colaborador'}</span><br>${comissaoLabel}</div>
        ${!p.isOwner ? `<button class="btnEditarComissao" data-index="${index}" style="background:transparent;border:1px solid #444;color:#888;border-radius:8px;padding:6px 10px;cursor:pointer;font-size:12px;">✏️ Comissão</button>` : '<div style="color:#4CAF50;font-size:12px;">Ativo</div>'}
      </div>`;
  });

  document.querySelectorAll(".btnEditarComissao").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const index = e.target.getAttribute("data-index");
      const p = profissionaisConfig[index];
      const atual = p.commission !== undefined ? p.commission : 60;
      const novoValor = prompt(`Comissão de ${p.name} (%)
Atual: ${atual}%

Digite o novo percentual:`, atual);
      if (novoValor === null) return;
      const numero = Number(novoValor);
      if (isNaN(numero) || numero < 0 || numero > 100) return alert("Percentual inválido. Digite um número entre 0 e 100.");
      profissionaisConfig[index].commission = numero;
      await updateDoc(doc(db, "tenants", tenantId), { professionals: profissionaisConfig });
      renderConfigPanel();
      alert(`✅ Comissão de ${p.name} atualizada para ${numero}%`);
    });
  });

  servicesData.forEach((s, index) => {
    const isProduto = s.type === "product";
    const badge = isProduto
      ? `<span style="background:rgba(224,185,118,0.15);color:#e0b976;border:1px solid #e0b976;border-radius:6px;font-size:10px;padding:2px 6px;font-weight:700;">PRODUTO</span>`
      : "";
    const metaInfo = isProduto
      ? `Produto adicional • R$ ${s.price}`
      : `${s.duration} min • R$ ${s.price}`;

    servicesList.innerHTML += `
      <div class="config-list-item">
        <div style="display:flex; align-items:center; gap:12px;">
            ${s.image ? `<img src="${s.image}" style="width:36px; height:36px; border-radius:8px; object-fit:cover;">` : ''}
            <div><strong>${s.name}</strong> ${badge}<br><span>${metaInfo}</span></div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <button class="btnEditarServico" data-index="${index}" title="Alterar o valor" style="background:transparent;border:1px solid #444;color:#e0b976;border-radius:8px;padding:4px 8px;cursor:pointer;font-size:11px;">✏️ Valor</button>
          <button class="btnToggleTipo" data-index="${index}" title="${isProduto ? 'Converter para Serviço' : 'Converter para Produto'}" style="background:transparent;border:1px solid #444;color:#888;border-radius:8px;padding:4px 8px;cursor:pointer;font-size:11px;">${isProduto ? "→ Serviço" : "→ Produto"}</button>
          <button class="btnRemoverServico" data-index="${index}" style="background:transparent; border:none; color:#ff5555; cursor:pointer; font-size:18px;">❌</button>
        </div>
      </div>`;
  });

  document.querySelectorAll(".btnEditarServico").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const index = e.currentTarget.getAttribute("data-index");
      const s = servicesData[index];
      if (!s) return;

      const atual = Number(s.price) || 0;
      const resposta = prompt(`Novo valor de "${s.name}" (R$)\nAtual: R$ ${atual}\n\nDigite o novo valor:`, atual);
      if (resposta === null) return;

      const texto = String(resposta).trim().replace(",", ".");
      const novo = Number(texto);
      if (texto === "" || !isFinite(novo) || novo < 0) {
        return alert("Valor inválido. Digite apenas números, por exemplo 35 ou 35,50.");
      }
      if (novo === atual) return;

      const anterior = s.price;
      s.price = novo;
      try {
        await updateDoc(doc(db, "tenants", tenantId), { services: servicesData });
        // mantém a lista do "Novo Agendamento" em dia com o novo valor
        const opt = Array.from(document.getElementById("manualService").options).find(o => o.value === s.id);
        if (opt) opt.textContent = `${s.name} - R$${novo}`;
        renderConfigPanel();
        alert(`✅ Valor de "${s.name}" atualizado para R$ ${novo.toFixed(2).replace(".", ",")}`);
      } catch (err) {
        s.price = anterior; // não deixa a tela mostrando um valor que não foi gravado
        console.error(err);
        alert("Erro ao gravar o novo valor. Tente novamente.");
      }
    });
  });

  document.querySelectorAll(".btnToggleTipo").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const index = e.target.getAttribute("data-index");
      const atual = servicesData[index].type;
      servicesData[index].type = atual === "product" ? "service" : "product";
      await salvarConfiguracoes(false);
      renderConfigPanel();
    });
  });

  document.querySelectorAll(".btnRemoverServico").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      if(!confirm("Remover este serviço do site?")) return;
      const index = e.target.getAttribute("data-index");
      servicesData.splice(index, 1);
      await salvarConfiguracoes(true);
    });
  });
}

// ==========================================
// 🕐 HORÁRIOS DA EQUIPE — o gestor define os dias, horários e datas especiais de cada barbeiro
// ==========================================
const NOMES_DIAS = { 1: "Segunda", 2: "Terça", 3: "Quarta", 4: "Quinta", 5: "Sexta", 6: "Sábado", 0: "Domingo" };
const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0];
const OPCOES_INTERVALO = [15, 20, 30, 40, 45, 60, 90, 120];
let hrProfAtual = null; // barbeiro escolhido no cartão de horários

function cfgHorarios() {
  return { hoursByProf, workingHours, workingHoursByDay, closedDays };
}
function escHr(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function hojeIso() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
}
function paraMin(hhmm) { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; }
function nomeBarbeiro(id) { const p = profissionaisConfig.find(x => x.id === id); return p ? p.name : id; }
function textoPeriodos(per) { return per.length ? per.map(p => p.replace("-", "–")).join(" e ") : "Fechado"; }

// Dia apagado no slider: colaborador vê o dele; o gestor vê apagado só se TODOS estiverem fechados
function diaFechadoNoPainel(iso) {
  const cfg = cfgHorarios();
  if (loggedRole && loggedRole !== "admin") return horariosDoDia(cfg, loggedRole, iso).length === 0;
  const equipe = profissionaisConfig.length ? profissionaisConfig : [{ id: null }];
  return equipe.every(p => horariosDoDia(cfg, p.id, iso).length === 0);
}

function marcarDiasFechados() {
  document.querySelectorAll("#adminDateSlider .date-card").forEach(card => {
    const iso = card.dataset.date;
    if (!iso) return;
    const fechado = diaFechadoNoPainel(iso);
    card.style.opacity = fechado ? "0.4" : "";
    card.style.borderColor = fechado ? "#ff5555" : "";
    card.title = fechado ? "Dia de folga" : "";
    const dia = card.querySelector(".date-card__weekday");
    if (dia) dia.style.color = fechado ? "#ff5555" : "";
    const mes = card.querySelector(".date-card__month");
    if (mes) mes.textContent = fechado ? "🚫" : (card.dataset.mes || "");
  });
}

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

// cópia do horário salvo de um barbeiro, sem as datas que já passaram
function copiaDoHorario(id) {
  const atual = hoursByProf[id] || {};
  const hoje = hojeIso();
  const dates = {};
  Object.entries(atual.dates || {}).forEach(([d, p]) => { if (d >= hoje) dates[d] = p; });
  const copia = { dates };
  if (atual.week) copia.week = JSON.parse(JSON.stringify(atual.week));
  if (atual.interval !== undefined) copia.interval = atual.interval;
  return copia;
}

// grava só os barbeiros alterados (campo hoursByProf.<id>); nada mais do documento é tocado
async function gravarHorarios(mudancas, mensagem) {
  const atualizacao = {};
  Object.entries(mudancas).forEach(([id, obj]) => { atualizacao[`hoursByProf.${id}`] = obj; });
  try {
    await updateDoc(doc(db, "tenants", tenantId), atualizacao);
    Object.assign(hoursByProf, mudancas);
    renderHorariosEquipe();
    marcarDiasFechados(); renderBlockSlots(); updateManualSlots();
    alert(mensagem);
    return true;
  } catch (e) {
    console.error(e);
    alert("❌ Não foi possível gravar. Verifique a internet e tente de novo.");
    return false;
  }
}

function renderHorariosEquipe() {
  const servicesList = document.getElementById("configServicesList");
  if (!servicesList) return;
  let box = document.getElementById("configHorariosBox");
  if (!box) {
    const cardServicos = servicesList.closest(".premium-card");
    box = document.createElement("div");
    box.id = "configHorariosBox";
    box.className = "premium-card";
    cardServicos.parentNode.insertBefore(box, cardServicos);
  }
  if (!hrProfAtual || !profissionaisConfig.some(p => p.id === hrProfAtual)) hrProfAtual = profissionaisConfig.length ? profissionaisConfig[0].id : null;
  if (!hrProfAtual) { box.innerHTML = "<h3>🕐 Horários da Equipe</h3><p class='hr-ajuda'>Nenhum barbeiro cadastrado.</p>"; return; }

  const id = hrProfAtual;
  const nome = escHr(nomeBarbeiro(id));
  const meu = hoursByProf[id] || {};
  const cfg = cfgHorarios();
  const intervaloAtual = intervaloDoBarbeiro(hoursByProf, id) || 0;

  let dias = "";
  ORDEM_DIAS.forEach(dia => {
    // sem horário próprio ainda: mostra a regra que vale hoje (segunda fechada, domingo até 12h etc.)
    const periodos = meu.week && Array.isArray(meu.week[dia]) ? meu.week[dia] : horarioDaLojaNoDiaDaSemana(cfg, dia);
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
  const opcoesBarbeiros = profissionaisConfig.map(p => `<option value="${escHr(p.id)}">${p.isOwner ? "👑" : "✂️"} ${escHr(p.name)}</option>`).join("");

  box.innerHTML = `
    <h3>🕐 Horários da Equipe</h3>
    <p class="hr-ajuda">Escolha o barbeiro e ajuste os dias e horários dele. Vale para o site do cliente e para o painel.</p>
    <select id="hrProf" class="premium-input">${opcoesBarbeiros}</select>
    <label class="hr-rotulo" style="margin-top: 14px;">Os horários de ${nome} começam de quanto em quanto tempo?</label>
    <select id="hrIntervalo" class="premium-input">${opcoes.join("")}</select>
    <div id="hrSemana">${dias}</div>
    <button id="btnSalvarHorarios" class="premium-btn-main">Salvar horários de ${nome}</button>

    <h3 style="margin-top: 28px;">📅 Datas especiais</h3>
    <p class="hr-ajuda">Para abrir um dia de folga (ex.: segunda antes de feriado), mudar o horário de um dia ou fechar uma data.</p>
    <div class="hr-dia" id="hrNovaData">
      <input type="date" id="hrData" class="premium-input" min="${hojeIso()}">
      <select id="hrDataTipo" class="premium-input" style="margin-top: 8px;">
        <option value="fechado">🚫 Fechado o dia todo</option>
        <option value="aberto">✅ Horário especial</option>
      </select>
      <div id="hrDataTurnos" class="hr-turnos" style="display:none; margin-top: 8px;">${htmlTurnos(null)}</div>
      <label class="hr-check"><input type="checkbox" id="hrDataEquipe"> Aplicar para toda a equipe</label>
      <button id="btnAddData" class="premium-btn-secondary">+ Adicionar data especial de ${nome}</button>
    </div>
    <div id="hrDatasLista"></div>`;

  document.getElementById("hrProf").value = id;
  document.getElementById("hrIntervalo").value = String(intervaloAtual);
  document.getElementById("hrProf").addEventListener("change", (e) => { hrProfAtual = e.target.value; renderHorariosEquipe(); });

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
  document.getElementById("hrDataEquipe").addEventListener("change", (e) => {
    document.getElementById("btnAddData").textContent = e.target.checked ? "+ Adicionar data especial para toda a equipe" : `+ Adicionar data especial de ${nomeBarbeiro(id)}`;
  });
  document.getElementById("btnSalvarHorarios").addEventListener("click", salvarHorariosDoBarbeiro);
  document.getElementById("btnAddData").addEventListener("click", adicionarDataEspecial);
  renderDatasEspeciais();
}

function renderDatasEspeciais() {
  const lista = document.getElementById("hrDatasLista");
  if (!lista) return;
  const id = hrProfAtual;
  const datas = (hoursByProf[id] && hoursByProf[id].dates) || {};
  const hoje = hojeIso();
  const chaves = Object.keys(datas).filter(d => d >= hoje).sort();
  if (!chaves.length) { lista.innerHTML = `<p class='hr-ajuda' style='margin-top: 12px;'>Nenhuma data especial para ${escHr(nomeBarbeiro(id))}.</p>`; return; }
  const sem = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  lista.innerHTML = chaves.map(d => {
    const per = datas[d];
    return `
      <div class="config-list-item" style="margin-top: 8px;">
        <div><strong>${d.split("-").reverse().join("/")} (${sem[new Date(d + "T12:00:00").getDay()]})</strong><br><span>${per.length ? "✅ " : "🚫 "}${textoPeriodos(per)}</span></div>
        <button class="btnRemoverData" data-data="${d}" style="background:transparent; border:none; color:#ff5555; cursor:pointer; font-size:18px;">❌</button>
      </div>`;
  }).join("");
  lista.querySelectorAll(".btnRemoverData").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const d = e.currentTarget.getAttribute("data-data");
      const dataBr = d.split("-").reverse().join("/");
      if (!confirm(`Remover a data especial ${dataBr} de ${nomeBarbeiro(id)}? O dia volta ao horário normal da semana.`)) return;
      const mudancas = {};
      const outros = profissionaisConfig.filter(p => p.id !== id && hoursByProf[p.id] && hoursByProf[p.id].dates && d in hoursByProf[p.id].dates);
      const todos = outros.length && confirm(`${dataBr} também está marcada para ${outros.map(p => p.name).join(", ")}. Remover de toda a equipe?\n\nOK = remover de todos\nCancelar = só de ${nomeBarbeiro(id)}`);
      [id].concat(todos ? outros.map(p => p.id) : []).forEach(pid => {
        const c = copiaDoHorario(pid);
        delete c.dates[d];
        mudancas[pid] = c;
      });
      await gravarHorarios(mudancas, "✅ Data especial removida.");
    });
  });
}

async function salvarHorariosDoBarbeiro() {
  const id = hrProfAtual;
  const week = {};
  for (const diaBox of document.querySelectorAll("#hrSemana .hr-dia")) {
    const dia = diaBox.getAttribute("data-dia");
    if (!diaBox.querySelector(".hr-aberto").checked) { week[dia] = []; continue; }
    const r = lerTurnos(diaBox, NOMES_DIAS[dia]);
    if (r.erro) return alert("⚠️ " + r.erro);
    week[dia] = r.periodos;
  }
  if (ORDEM_DIAS.every(d => !week[d].length) && !confirm(`Todos os dias de ${nomeBarbeiro(id)} estão fechados. Os clientes não vão conseguir agendar com ele. Salvar mesmo assim?`)) return;
  const meu = copiaDoHorario(id);
  meu.week = week;
  meu.interval = Number(document.getElementById("hrIntervalo").value) || 0;
  await gravarHorarios({ [id]: meu }, `✅ Horários de ${nomeBarbeiro(id)} salvos! Já valem para o site do cliente.`);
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
  const equipe = document.getElementById("hrDataEquipe").checked;
  const ids = equipe ? profissionaisConfig.map(p => p.id) : [hrProfAtual];
  const mudancas = {};
  ids.forEach(pid => { const c = copiaDoHorario(pid); c.dates[data] = periodos; mudancas[pid] = c; });
  const quem = equipe ? "toda a equipe" : nomeBarbeiro(hrProfAtual);
  await gravarHorarios(mudancas, periodos.length
    ? `✅ ${data.split("-").reverse().join("/")} (${quem}): ${textoPeriodos(periodos)}.`
    : `✅ ${data.split("-").reverse().join("/")} fechado para ${quem}.`);
}

// 🕐 Colaborador: só consulta o próprio horário (quem muda é o gestor)
function renderMeuHorarioColaborador() {
  let box = document.getElementById("meuHorarioBox");
  if (!box) {
    const ancora = document.getElementById("btnToggleManual");
    if (!ancora) return;
    box = document.createElement("div");
    box.id = "meuHorarioBox";
    box.className = "premium-card";
    ancora.parentNode.insertBefore(box, ancora);
  }
  const cfg = cfgHorarios();
  const meu = hoursByProf[loggedRole] || {};
  const linhas = ORDEM_DIAS.map(dia => {
    const per = meu.week && Array.isArray(meu.week[dia]) ? meu.week[dia] : horarioDaLojaNoDiaDaSemana(cfg, dia);
    return `<div class="hr-resumo"><strong>${NOMES_DIAS[dia]}</strong><span>${textoPeriodos(per)}</span></div>`;
  }).join("");
  const hoje = hojeIso();
  const datas = Object.keys(meu.dates || {}).filter(d => d >= hoje).sort()
    .map(d => `<div class="hr-resumo"><strong>${d.split("-").reverse().join("/")}</strong><span>${meu.dates[d].length ? "✅ " : "🚫 "}${textoPeriodos(meu.dates[d])}</span></div>`).join("");
  box.innerHTML = `
    <details class="hr-meu">
      <summary>🕐 Meu horário</summary>
      ${linhas}
      ${datas ? `<div class="hr-rotulo" style="margin-top: 12px;">📅 Datas especiais</div>${datas}` : ""}
      <p class="hr-ajuda" style="margin: 12px 0 0 0;">Para mudar, fale com o gestor.</p>
    </details>`;
}

const imageSheetOverlay = document.getElementById("imageSheetOverlay");
const sheetBtnGaleria = document.getElementById("sheetBtnGaleria");
const sheetBtnPadrao = document.getElementById("sheetBtnPadrao");
let currentNewServiceId = null;

document.getElementById("btnAddNewService").addEventListener("click", async () => {
  const nome = prompt("Nome do novo item (ex: Degradê, Pomada XYZ):");
  if (!nome) return;
  const preco = prompt("Preço (ex: 70):");
  if (!preco) return;

  // 🔥 OPÇÃO A: Pergunta se é serviço ou produto
  const tipoResposta = confirm("É um SERVIÇO com horário na agenda?\n\n✅ OK = Serviço (aparece na agenda)\n❌ Cancelar = Produto adicional (sem horário)");
  const tipo = tipoResposta ? "service" : "product";

  let duracao = "40";
  if (tipo === "service") {
    duracao = prompt("Duração em minutos (ex: 40):");
    if (!duracao) return;
  }

  document.getElementById("btnAddNewService").textContent = "A preparar...";

  const newId = nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, '-');
  currentNewServiceId = newId; 
  const imageUrl = "https://cdn-icons-png.flaticon.com/512/6573/6573138.png"; 

  servicesData.push({ 
    id: newId, name: nome, price: Number(preco), duration: Number(duracao), image: imageUrl, type: tipo
  });
  
  await salvarConfiguracoes(false);
  imageSheetOverlay.classList.add("is-open");
  document.getElementById("btnAddNewService").textContent = "+ Adicionar Novo Serviço";
});

sheetBtnGaleria.addEventListener("click", () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*'; 

  input.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    sheetBtnGaleria.textContent = "A processar...";
    imageSheetOverlay.classList.remove("is-open"); 

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 300; 
        const scaleSize = MAX_WIDTH / img.width;
        canvas.width = MAX_WIDTH;
        canvas.height = img.height * scaleSize;

        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const base64Image = canvas.toDataURL('image/jpeg', 0.7); 
        
        const index = servicesData.findIndex(s => s.id === currentNewServiceId);
        if (index !== -1) {
          servicesData[index].image = base64Image;
          await salvarConfiguracoes(true); 
        }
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
  alert("Configurações atualizadas com sucesso!");
});

async function salvarConfiguracoes(mostrarAlerta = true) {
  try {
    document.getElementById("btnAddNewService").textContent = "A gravar...";
    await updateDoc(doc(db, "tenants", tenantId), {
      services: servicesData
    });
    
    if (mostrarAlerta) {
        alert("Configurações atualizadas com sucesso!");
    }
    
    document.getElementById("btnAddNewService").textContent = "+ Adicionar Novo Serviço";
    renderConfigPanel(); 
  } catch(e) {
    alert("Erro ao gravar. Tente novamente.");
    console.error(e);
  }
}

const dateInput = document.getElementById("adminDate");
const listDiv = document.getElementById("appointmentsList");
const totalHead = document.getElementById("totalAppointments");

function renderAdminDateCards() {
  const dateSlider = document.getElementById("adminDateSlider");
  if (!dateSlider) return;
  dateSlider.innerHTML = "";

  const today = new Date();
  const diasSemana = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const meses = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

  for (let i = -3; i <= bookingDays; i++) { // 🔥 Acompanha o bookingDays do Firestore
    const d = new Date(today);
    d.setDate(today.getDate() + i);

    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const isoDate = `${year}-${month}-${day}`;

    const card = document.createElement("div");
    card.className = "date-card";
    card.dataset.date = isoDate;
    card.dataset.mes = meses[d.getMonth()];

    // 🔥 DIAS FECHADOS: Admin vê o dia mas com indicação visual de folga
    const isClosed = diaFechadoNoPainel(isoDate); // 🕐 colaborador: o dele; gestor: só se todos estiverem fechados
    if (isClosed) {
      card.style.opacity = "0.4";
      card.style.borderColor = "#ff5555";
      card.title = "Dia de folga";
    }
    
    if (i === 0) {
      card.classList.add("is-selected");
      dateInput.value = isoDate; 
      loadAppointments(isoDate); 
    }

    card.innerHTML = `<span class="date-card__weekday" style="${isClosed ? 'color:#ff5555;' : ''}">${i===0?"HOJE":diasSemana[d.getDay()]}</span><span class="date-card__day">${String(d.getDate()).padStart(2, '0')}</span><span class="date-card__month">${isClosed ? '🚫' : meses[d.getMonth()]}</span>`;

    card.addEventListener("click", () => {
      document.querySelectorAll("#adminDateSlider .date-card").forEach(c => c.classList.remove("is-selected"));
      card.classList.add("is-selected");
      dateInput.value = isoDate;
      loadAppointments(isoDate);
    });

    dateSlider.appendChild(card);
  }
}

function loadAppointments(dateStr) {
  listDiv.innerHTML = "<p style='color: #888; text-align: center; padding: 20px;'>Buscando horários...</p>";
  
  if (currentSnapshotUnsubscribe) currentSnapshotUnsubscribe();

  const q = query(collection(db, "appointments"), where("tenantId", "==", tenantId), where("date", "==", dateStr));

  currentSnapshotUnsubscribe = onSnapshot(q, (snap) => {
    allAppointmentsForDay = []; 
    snap.forEach(d => allAppointmentsForDay.push({ id: d.id, ...d.data() }));

    allAppointmentsForDay.sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));

    renderBlockSlots(); 
    updateManualSlots(); 
    renderAppointmentsList(); 
  });
}

function renderAppointmentsList() {
  listDiv.innerHTML = "";
  const profFiltro = mainProfFilter.value;

  let appsToRender = allAppointmentsForDay;
  
  if (profFiltro !== "todos") {
    appsToRender = allAppointmentsForDay.filter(a => a.professionalId === profFiltro);
  }

  appsToRender = appsToRender.filter(a => !(a.clientName === "⛔ BLOQUEIO DE AGENDA" && a.status === "cancelled"));

  let totalAgendamentos = 0;
  let totalFaturamento = 0;
  let totalFinalizados = 0;

  appsToRender.forEach(app => {
    const isBlock = app.clientName === "⛔ BLOQUEIO DE AGENDA";
    const isCancelled = app.status === "cancelled";
    const isCompleted = app.status === "completed";

    if (!isBlock && !isCancelled) {
      totalAgendamentos++;
      totalFaturamento += (Number(app.servicePrice) || 0);
      if (isCompleted) totalFinalizados++;
    }
  });

  document.getElementById("metricAgendamentos").textContent = totalAgendamentos;
  document.getElementById("metricFaturamento").textContent = `R$ ${totalFaturamento}`;
  document.getElementById("metricFinalizados").textContent = totalFinalizados;


  if (appsToRender.length === 0) {
    totalHead.textContent = "Nenhum agendamento.";
    listDiv.innerHTML = "<p style='color: #888; text-align: center; padding: 20px;'>Agenda livre.</p>";
    return;
  }

  totalHead.textContent = `${appsToRender.length} compromisso(s)`;

  appsToRender.forEach(app => {
    const item = document.createElement("div");
    item.className = "admin-item";

    const isCancelled = app.status === "cancelled";
    const isCompleted = app.status === "completed"; 
    const isBlock = app.clientName === "⛔ BLOQUEIO DE AGENDA";
    
    let timeColor = "#e0b976"; let timeText = app.startTime;
    if (isCancelled) { timeColor = "#ff5555"; timeText = `${app.startTime} (Cancelado)`; } 
    else if (isCompleted) { timeColor = "#4CAF50"; timeText = `${app.startTime} (Finalizado)`; item.style.opacity = "0.6"; item.style.borderLeft = "4px solid #4CAF50"; } 
    else if (isBlock) { timeColor = "#888888"; }

    const profName = (app.professionalId || "desconhecido").charAt(0).toUpperCase() + (app.professionalId || "").slice(1);

    if (isBlock) {
      item.style.borderLeft = "4px solid #888"; item.style.opacity = "0.8";
      item.innerHTML = `<div class="admin-item__top"><div class="admin-item__time" style="color: ${timeColor};">${timeText}</div><div class="admin-item__prof">${profName}</div></div><div class="admin-item__client" style="color: #ff5555; font-weight: bold;">⛔ HORÁRIO FECHADO</div>`;
    } else {
      item.innerHTML = `<div class="admin-item__top"><div class="admin-item__time" style="color: ${timeColor};">${timeText}</div><div class="admin-item__prof">${profName}</div></div><div class="admin-item__client">${app.clientName || 'Sem Nome'} <br> <span style="font-size: 0.85rem; color: #aaa;">${app.clientPhone || ''}</span></div><div class="admin-item__service">${app.serviceName || 'Serviço'}</div>`;
    }

    const actionsDiv = document.createElement("div");
    actionsDiv.style.display = "flex"; actionsDiv.style.gap = "8px"; actionsDiv.style.marginTop = "10px";

    if (isCompleted) {
      actionsDiv.innerHTML = `<span style="color: #4CAF50; font-weight: bold; font-size: 14px; padding: 8px 0;">✅ Finalizado</span>`;
    } else if (isCancelled) {
      actionsDiv.innerHTML = `<button class="premium-btn-danger" style="margin:0; padding:10px;" onclick="excluirApp('${app.id}')">🗑️ Excluir da Tela</button>`;
    } else {
      if (!isBlock) {
        actionsDiv.innerHTML += `<button class="premium-btn-main" style="margin:0; padding:10px; background:#4CAF50; color:#fff;" onclick="finalizarApp('${app.id}')">✅ Finalizar</button>`;
        
        if (app.clientPhone && app.clientPhone.replace(/\D/g, '').length >= 10) {
          actionsDiv.innerHTML += `<button class="premium-btn-secondary" style="margin:0; padding:10px; color:#25D366; border-color:#25D366; background: rgba(37, 211, 102, 0.05);" onclick="lembrarApp('${app.clientName}', '${app.serviceName}', '${app.date}', '${app.startTime}', '${app.clientPhone}')">🔔 Lembrar</button>`;
        }
      }
      actionsDiv.innerHTML += `<button class="premium-btn-danger" style="margin:0; padding:10px;" onclick="cancelarApp('${app.id}', ${isBlock})">${isBlock ? 'Desbloquear' : 'Cancelar'}</button>`;
    }
    item.appendChild(actionsDiv);
    listDiv.appendChild(item);
  });
}

async function limparTravasDoAgendamento(appointmentId) {
  try {
    const lockQuery = query(collection(db, "slotLocks"), where("appointmentId", "==", appointmentId));
    const lockSnapshot = await getDocs(lockQuery);
    lockSnapshot.forEach(async (documento) => {
      await deleteDoc(doc(db, "slotLocks", documento.id));
    });

    const publicQuery = query(collection(db, "appointmentsPublic"), where("appointmentId", "==", appointmentId));
    const publicSnapshot = await getDocs(publicQuery);
    publicSnapshot.forEach(async (documento) => {
      await deleteDoc(doc(db, "appointmentsPublic", documento.id));
    });
  } catch (error) {
    console.error("Erro ao limpar travas do Firebase:", error);
  }
}

window.excluirApp = async (id) => { 
  if (confirm("Limpar da tela definitivamente?")) {
    await deleteDoc(doc(db, "appointments", id)); 
    await limparTravasDoAgendamento(id); 
  }
};

window.finalizarApp = async (id) => { 
  if (confirm("Marcar como concluído?")) {
    await updateDoc(doc(db, "appointments", id), { status: "completed" }); 
    await limparTravasDoAgendamento(id); 
  }
};

window.cancelarApp = async (id, isBlock) => { 
  if (confirm(isBlock ? "Liberar horário?" : "Cancelar cliente?")) {
    await updateDoc(doc(db, "appointments", id), { status: "cancelled" }); 
    await limparTravasDoAgendamento(id); 
  }
};

window.lembrarApp = (nome, servico, data, hora, telefone) => {
    let phoneLimpo = telefone.replace(/\D/g, '');
    if (phoneLimpo.length <= 11) phoneLimpo = "55" + phoneLimpo;
    
    const dataFormatada = data.split("-").reverse().join("/");
    let msg = '';
    
    const hoje = new Date();
    const dataHojeStr = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    
    if (data === dataHojeStr) {
        msg = `Olá *${nome}*! Passando para confirmar o seu horário de *${servico}* HOJE às *${hora}*. Tudo certo? 👍`;
    } else {
        msg = `Olá *${nome}*! Passando para lembrar do seu horário de *${servico}* amanhã (${dataFormatada}) às *${hora}*. Confirmado? 👍`;
    }
    
    window.open(`https://api.whatsapp.com/send?phone=${phoneLimpo}&text=${encodeURIComponent(msg)}`, '_blank');
};

function addMinutes(time, minsToAdd) {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minsToAdd;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function updateManualSlots() {
  const profId = manualProfSelect.value; 
  const serviceId = document.getElementById("manualService").value;
  const timeSelect = document.getElementById("manualTime"); 
  timeSelect.innerHTML = '<option value="">Horário...</option>';
  document.getElementById("btnConfirmManual").disabled = true;

  if (!profId || !serviceId) return;
  const service = servicesData.find(s => s.id === serviceId);
  
  // 🔥 BLINDAGEM ANTI-CRASH: Força o start e end para o gerador antigo não travar a tela
  const profAppointments = allAppointmentsForDay
    .filter(a => String(a.professionalId).trim().toLowerCase() === String(profId).trim().toLowerCase() && a.status !== "cancelled")
    .map(a => ({ ...a, start: a.startTime, end: a.endTime }));
  
  // 🕐 horário do barbeiro neste dia (semana + datas especiais)
  const periodosDoDia = horariosDoDia(cfgHorarios(), profId, dateInput.value);
  const duracaoServico = Number(service.duration) || 0;
  let slots = (periodosDoDia.length && duracaoServico > 0)
    ? generateAvailableSlots(periodosDoDia, profAppointments, duracaoServico, intervaloDoBarbeiro(hoursByProf, profId) || duracaoServico)
    : [];
  if (!periodosDoDia.length) { const aviso = new Option("— Fechado neste dia —", ""); aviso.disabled = true; timeSelect.appendChild(aviso); }
  
  // 🔥 ADMIN: Sem filtro de horário passado — barbeiro pode registrar atendimentos retroativos

  slots.forEach(time => timeSelect.appendChild(new Option(time, time)));

  // 🔥 HORÁRIO LIVRE: Opção para o barbeiro digitar qualquer horário
  const optLivre = new Option("✏️ Outro horário (digitar)...", "__livre__");
  timeSelect.appendChild(optLivre);

  timeSelect.disabled = false;
}

document.getElementById("btnConfirmManual").addEventListener("click", async () => {
  const btn = document.getElementById("btnConfirmManual");
  btn.disabled = true; btn.textContent = "Aguarde...";
  const service = servicesData.find(s => s.id === document.getElementById("manualService").value);
  const timeSelect = document.getElementById("manualTime").value;
  // 🔥 HORÁRIO LIVRE: Se barbeiro escolheu "outro horário", usa o input livre
  const timeLivre = document.getElementById("manualTimeLivre").value.trim();
  const time = timeSelect === "__livre__" ? timeLivre : timeSelect;
  if (!time) return alert("Digite um horário válido (ex: 19:00).");

  const payload = {
    tenantId: tenantId,
    professionalId: manualProfSelect.value,
    serviceName: service.name,
    servicePrice: service.price,
    date: dateInput.value,
    startTime: time,
    endTime: addMinutes(time, service.duration),
    clientName: document.getElementById("manualClientName").value || "Cliente Balcão",
    clientPhone: document.getElementById("manualClientPhone").value.replace(/[^\d]/g, ""),
    status: "confirmed"
  };

  try {
    await createAppointment(payload);
    document.getElementById('secaoManual').style.display = 'none';
  } catch (e) {
    alert("Erro ao marcar manualmente: " + e.message);
  } finally {
    btn.textContent = "Confirmar"; btn.disabled = false;
  }
});

function renderBlockSlots() {
  const profId = blockProfSelect.value; const blockSlotsDiv = document.getElementById("blockSlots");
  blockSlotsDiv.innerHTML = ""; document.getElementById("btnConfirmBlock").disabled = true;
  if (!profId) return;

  const menorDuracao = servicesData.length > 0
    ? Math.min(...servicesData.map(s => Number(s.duration) || 40))
    : 40;

  // 🔥 BLINDAGEM ANTI-CRASH: Força o start e end para o gerador antigo não travar a tela
  const profAppointments = allAppointmentsForDay
    .filter(a => String(a.professionalId).trim().toLowerCase() === String(profId).trim().toLowerCase() && a.status !== "cancelled")
    .map(a => ({ ...a, start: a.startTime, end: a.endTime }));
    
  const periodosDoDia = horariosDoDia(cfgHorarios(), profId, dateInput.value);
  if (!periodosDoDia.length) { blockSlotsDiv.innerHTML = "<p style='color:#888; font-size:13px;'>Fechado neste dia: não há horários para bloquear.</p>"; return; }
  const tamanhoBloqueio = intervaloDoBarbeiro(hoursByProf, profId) || menorDuracao; // 🕐 bloqueia um horário inteiro
  let slots = generateAvailableSlots(periodosDoDia, profAppointments, tamanhoBloqueio);
  
  slots.forEach(time => {
    const btn = document.createElement("button"); btn.className = "slot"; btn.textContent = time;
    btn.onclick = () => {
      blockSlotsDiv.querySelectorAll('button').forEach(b => b.classList.remove('is-selected'));
      btn.classList.add('is-selected'); document.getElementById("btnConfirmBlock").disabled = false;
      document.getElementById("btnConfirmBlock").setAttribute("data-time", time);
    };
    blockSlotsDiv.appendChild(btn);
  });
}

document.getElementById("btnConfirmBlock").addEventListener("click", async () => {
  const menorDuracao = servicesData.length > 0 ? Math.min(...servicesData.map(s => Number(s.duration) || 40)) : 40;
  const time = document.getElementById("btnConfirmBlock").getAttribute("data-time");
  
  const payload = {
    tenantId: tenantId,
    professionalId: blockProfSelect.value,
    serviceName: "Bloqueio Manual",
    servicePrice: 0,
    date: dateInput.value,
    startTime: time,
    endTime: addMinutes(time, intervaloDoBarbeiro(hoursByProf, blockProfSelect.value) || menorDuracao),
    clientName: "⛔ BLOQUEIO DE AGENDA",
    clientPhone: "",
    status: "confirmed"
  };

  await createAppointment(payload);
});

document.getElementById("btnBlockWholeDay").addEventListener("click", async () => {
  if (confirm("Fechar o dia inteiro?")) {
    const payload = {
      tenantId: tenantId,
      professionalId: blockProfSelect.value,
      serviceName: "Dia Fechado",
      servicePrice: 0,
      date: dateInput.value,
      startTime: "00:00",
      endTime: "23:59",
      clientName: "⛔ BLOQUEIO DE AGENDA",
      clientPhone: "",
      status: "confirmed"
    };
    await createAppointment(payload);
  }
});

document.getElementById('btnToggleManual').onclick = function() {
  const s = document.getElementById('secaoManual'); s.style.display = s.style.display === 'none' ? 'block' : 'none';
};
document.getElementById('btnToggleBloqueio').onclick = function() {
  const s = document.getElementById('secaoBloqueio'); s.style.display = s.style.display === 'none' ? 'block' : 'none';
};

// ==========================================
// 🔥 VENDA AVULSA DE PRODUTOS
// ==========================================
document.getElementById('btnToggleVendaAvulsa').onclick = function() {
  const s = document.getElementById('secaoVendaAvulsa');
  const isOpen = s.style.display !== 'none';
  s.style.display = isOpen ? 'none' : 'block';
  this.textContent = isOpen ? '🛒 Venda Avulsa' : '🔼 Fechar Venda';

  if (!isOpen) {
    // Preenche os produtos disponíveis
    const produtosDiv = document.getElementById('vendaProdutosList');
    produtosDiv.innerHTML = '';
    const apenasProdutos = servicesData.filter(s => s.type === 'product');

    if (apenasProdutos.length === 0) {
      produtosDiv.innerHTML = '<p style="color:#888;font-size:13px;">Nenhum produto cadastrado. Vá em ⚙️ Config e adicione um produto.</p>';
      return;
    }

    apenasProdutos.forEach(p => {
      const item = document.createElement('div');
      item.setAttribute('data-produto-id', p.id);
      item.setAttribute('data-produto-name', p.name);
      item.setAttribute('data-produto-price', p.price);
      item.style.cssText = 'display:flex;align-items:center;gap:12px;background:#111;border:1px solid #2a2a2a;border-radius:12px;padding:12px 14px;margin-bottom:8px;cursor:pointer;transition:border-color 0.2s;';
      item.innerHTML = `
        <div style="flex:1;">
          <div style="color:#fff;font-weight:600;font-size:14px;">${p.name}</div>
          <div style="color:#888;font-size:12px;">R$ ${Number(p.price).toFixed(2).replace('.', ',')}</div>
        </div>
        <div class="venda-check" style="width:26px;height:26px;border-radius:50%;border:2px solid #444;display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0;transition:0.2s;"></div>
      `;
      item.addEventListener('click', () => {
        const on = item.classList.toggle('venda-produto-selected');
        item.style.borderColor = on ? '#e0b976' : '#2a2a2a';
        item.querySelector('.venda-check').textContent = on ? '✅' : '';
        item.querySelector('.venda-check').style.borderColor = on ? '#e0b976' : '#444';
        atualizarTotalVenda();
      });
      produtosDiv.appendChild(item);
    });
  }
};

function atualizarTotalVenda() {
  const selecionados = document.querySelectorAll('.venda-produto-selected');
  const total = Array.from(selecionados).reduce((acc, el) => acc + (Number(el.getAttribute('data-produto-price')) || 0), 0);
  const btnConfirmar = document.getElementById('btnConfirmVenda');
  const totalEl = document.getElementById('vendaTotalDisplay');
  if (totalEl) totalEl.textContent = `Total: R$ ${total.toFixed(2).replace('.', ',')}`;
  if (btnConfirmar) btnConfirmar.disabled = selecionados.length === 0;
}

document.getElementById('btnConfirmVenda').addEventListener('click', async () => {
  const btn = document.getElementById('btnConfirmVenda');
  const clientName = document.getElementById('vendaClientName').value.trim() || 'Cliente Balcão';
  const profId = document.getElementById('vendaProf').value;
  const dateStr = document.getElementById('adminDate').value;

  const selecionados = Array.from(document.querySelectorAll('.venda-produto-selected'));
  if (selecionados.length === 0) return alert('Selecione ao menos um produto.');
  if (!profId) return alert('Selecione o barbeiro responsável.');

  btn.disabled = true; btn.textContent = 'Registrando...';

  try {
    const { collection, addDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    const { db } = await import("../../firebase/config.js");

    for (const el of selecionados) {
      await addDoc(collection(db, 'appointments'), {
        tenantId,
        professionalId: profId,
        date: dateStr,
        startTime: '00:00',
        endTime: '00:00',
        clientName,
        clientPhone: '',
        serviceName: el.getAttribute('data-produto-name'),
        servicePrice: Number(el.getAttribute('data-produto-price')) || 0,
        status: 'completed', // Já vai direto como finalizado no financeiro
        type: 'venda-avulsa',
        createdAt: serverTimestamp()
      });
    }

    // Limpa o formulário
    document.getElementById('vendaClientName').value = '';
    document.querySelectorAll('.venda-produto-selected').forEach(el => {
      el.classList.remove('venda-produto-selected');
      el.style.borderColor = '#2a2a2a';
      el.querySelector('.venda-check').textContent = '';
    });
    atualizarTotalVenda();
    alert('✅ Venda registrada com sucesso!');
    document.getElementById('secaoVendaAvulsa').style.display = 'none';
    document.getElementById('btnToggleVendaAvulsa').textContent = '🛒 Venda Avulsa';
  } catch (e) {
    console.error(e);
    alert('Erro ao registrar venda: ' + e.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Registrar Venda';
  }
});