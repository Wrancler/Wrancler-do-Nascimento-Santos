import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { collection, query, where, getDocs, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { db } from "../../firebase/config.js";
import { getTenantConfig } from "../../firebase/tenants.js";

function getParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

const tenantId = getParam("tenant") || "biel-do-corte";
let profSelecionadoAtual = "todos";
let configProfissionais = []; // 🔥 Guarda os profissionais com comissão
let timerPeriodo = null;          // espera ao digitar datas no "Período Personalizado"
let buscaAtual = 0;               // identifica a busca mais recente (descarta respostas antigas)
const DATA_MINIMA = "2020-01-01"; // ignora anos parciais enquanto digita (ex.: 0002, 0202)

// ==========================================
// 1. NAVEGAÇÃO E INÍCIO DIRETO
// ==========================================
// AQUI ESTAVA O BUG: Chamámos a função correta agora!
initFinanceiro();

document.getElementById("btnVoltar").addEventListener("click", () => {
  // 🔥 CORREÇÃO: history.back() volta sem recarregar o dashboard, preservando o login
  history.back();
});

// ==========================================
// 2. INICIALIZAÇÃO DOS DADOS E ABAS
// ==========================================
const dateStart = document.getElementById("dateStart");
const dateEnd = document.getElementById("dateEnd");
const profPills = document.getElementById("profPills"); 
const financeList = document.getElementById("financeList");
const totCortes = document.getElementById("totCortes");
const totValor = document.getElementById("totValor");

function formatarDataIso(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

async function initFinanceiro() {
  try {
    const config = await getTenantConfig(tenantId);
    
    // 🔥 CORREÇÃO: Verifica tanto localStorage quanto sessionStorage
    const cracha = localStorage.getItem("crachaFinanceiro_" + tenantId) || sessionStorage.getItem("crachaFinanceiro");
    // 🔒 PIN do gestor no documento separado (tenantsPrivate); o financePin antigo fica só como reserva
    let pinGestor = config.financePin ? String(config.financePin) : "";
    try {
      const priv = await getDoc(doc(db, "tenantsPrivate", tenantId));
      const pins = priv.exists() ? (priv.data().pins || {}) : {};
      if (pins.admin) pinGestor = String(pins.admin);
    } catch (e) { console.error("Erro ao ler o PIN do gestor:", e); }
    if (!pinGestor || cracha !== pinGestor) {
      alert("⚠️ Acesso Restrito: Digite o PIN correto no painel para acessar.");
      window.location.href = `dashboard.html?tenant=${encodeURIComponent(tenantId)}`;
      return; 
    }

    // GERA OS BOTÕES DAS ABAS (PILLS) DINAMICAMENTE
    profPills.innerHTML = `<button class="pill-btn active" data-id="todos">💰 Todos (Geral)</button>`;
    
    if (config.professionals) {
      configProfissionais = config.professionals; // 🔥 Salva para usar na comissão
      config.professionals.forEach(p => {
        profPills.innerHTML += `<button class="pill-btn" data-id="${p.id}">✂️ ${p.name}</button>`;
      });
    }

    // Adiciona a ação de clique nas Abas
    document.querySelectorAll(".pill-btn").forEach(btn => {
      btn.addEventListener("click", (e) => {
        // Tira a cor dourada de todos
        document.querySelectorAll(".pill-btn").forEach(b => b.classList.remove("active"));
        // Coloca a cor dourada no botão clicado
        e.target.classList.add("active");
        
        // Atualiza a variável e recalcula a matemática!
        profSelecionadoAtual = e.target.getAttribute("data-id");
        calcularFinancas();
      });
    });

    // Renderiza a roleta de datas nova!
    renderFinanceDateCards();

  } catch(e) { 
    console.error("Erro ao carregar configurações:", e); 
    financeList.innerHTML = `<p style='color: #ff5555; text-align: center;'>Erro ao carregar. Verifique a internet.</p>`;
  }
}

// ==========================================
// 3. ROLETA DE DATAS (SLIDER PREMIUM)
// ==========================================
function definirFiltro(inicio, fim) {
  clearTimeout(timerPeriodo); // cancela espera pendente de datas digitadas
  dateStart.value = inicio;
  dateEnd.value = fim;
  calcularFinancas();
}

function renderFinanceDateCards() {
  const dateSlider = document.getElementById("financeDateSlider");
  if (!dateSlider) return;
  dateSlider.innerHTML = "";

  const today = new Date();
  const diasSemana = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const meses = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

  // 1º Card: RESUMO DO MÊS
  const cardMes = document.createElement("div");
  cardMes.className = "date-card";
  cardMes.style.minWidth = "85px";
  cardMes.innerHTML = `
    <span class="date-card__weekday" style="color: #e0b976; font-size: 10px;">RESUMO</span>
    <span class="date-card__day" style="font-size: 16px; margin: 8px 0;">O Mês</span>
    <span class="date-card__month">${meses[today.getMonth()]}</span>
  `;
  cardMes.addEventListener("click", () => {
    document.querySelectorAll("#financeDateSlider .date-card").forEach(c => c.classList.remove("is-selected"));
    cardMes.classList.add("is-selected");
    
    const primeiroDia = new Date(today.getFullYear(), today.getMonth(), 1);
    const ultimoDia = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    definirFiltro(formatarDataIso(primeiroDia), formatarDataIso(ultimoDia));
  });
  dateSlider.appendChild(cardMes);

  // Cartões de Dias (De hoje para trás, 15 dias)
  for (let i = 0; i >= -15; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const isoDate = formatarDataIso(d);

    const card = document.createElement("div");
    card.className = "date-card";
    
    // Deixa o dia de "HOJE" selecionado por padrão ao abrir
    if (i === 0) {
      card.classList.add("is-selected");
      definirFiltro(isoDate, isoDate); 
    }

    card.innerHTML = `
      <span class="date-card__weekday">${i === 0 ? "HOJE" : diasSemana[d.getDay()]}</span>
      <span class="date-card__day">${String(d.getDate()).padStart(2, '0')}</span>
      <span class="date-card__month">${meses[d.getMonth()]}</span>
    `;

    card.addEventListener("click", () => {
      document.querySelectorAll("#financeDateSlider .date-card").forEach(c => c.classList.remove("is-selected"));
      card.classList.add("is-selected");
      definirFiltro(isoDate, isoDate);
    });

    dateSlider.appendChild(card);
  }
}

// Atualiza ao usar as datas personalizadas
// 🔥 ECONOMIA DE LEITURAS: ao digitar o ano no PC, o navegador dispara "change" a cada dígito
// (0002, 0020, 0202, 2026). Cada um virava uma busca enorme. Agora espera a digitação
// terminar e ignora datas inválidas ou anteriores a 2020.
function aoMudarPeriodoPersonalizado() {
  document.querySelectorAll("#financeDateSlider .date-card").forEach(c => c.classList.remove("is-selected"));
  clearTimeout(timerPeriodo);
  timerPeriodo = setTimeout(() => {
    const ini = dateStart.value;
    const fim = dateEnd.value;
    if (!ini || !fim) return; // ainda preenchendo

    if (ini < DATA_MINIMA || fim < DATA_MINIMA || ini > fim) {
      buscaAtual++; // descarta qualquer busca em andamento
      totCortes.textContent = "—";
      totValor.textContent = "—";
      const cardComissaoEl = document.getElementById("cardComissao");
      if (cardComissaoEl) cardComissaoEl.style.display = "none";
      financeList.innerHTML = "<p style='color: #888; text-align: center; padding: 40px 20px;'>Período inválido. Use datas a partir de 2020, com o início antes do fim.</p>";
      return;
    }
    calcularFinancas();
  }, 700);
}
dateStart.addEventListener("change", aoMudarPeriodoPersonalizado);
dateEnd.addEventListener("change", aoMudarPeriodoPersonalizado);


// ==========================================
// 🔥 ECONOMIA DE LEITURAS (cota gratuita do Firestore)
// ==========================================
// Antes: cada toque em data/barbeiro lia TODOS os agendamentos da barbearia.
// Agora: lê só o período escolhido e guarda o resultado por 2 minutos,
// então trocar de barbeiro não gasta nenhuma leitura nova.
let cachePeriodo = { chave: null, quando: 0, promessa: null };
const CACHE_MS = 2 * 60 * 1000;

function buscarAgendamentosDoPeriodo(start, end) {
  const chave = `${tenantId}|${start}|${end}`;

  if (cachePeriodo.promessa && cachePeriodo.chave === chave && (Date.now() - cachePeriodo.quando) < CACHE_MS) {
    return cachePeriodo.promessa;
  }

  const promessa = (async () => {
    let snap;
    try {
      // Só o período escolhido (exige o índice composto: tenantId + date)
      const q = query(
        collection(db, "appointments"),
        where("tenantId", "==", tenantId),
        where("date", ">=", start),
        where("date", "<=", end)
      );
      snap = await getDocs(q);
    } catch (err) {
      if (err && err.code !== "failed-precondition") throw err;
      // Plano B: índice ainda não criado — usa a busca completa para a tela não quebrar.
      // A mensagem abaixo traz o link para criar o índice com um clique.
      console.warn("⚠️ Falta o índice (tenantId + date). Crie pelo link:", err.message);
      const qTudo = query(collection(db, "appointments"), where("tenantId", "==", tenantId));
      snap = await getDocs(qTudo);
    }
    return snap.docs.map(d => d.data());
  })();

  cachePeriodo = { chave, quando: Date.now(), promessa };

  // Se der erro, não guarda no cache (a próxima tentativa busca de novo)
  promessa.catch(() => {
    if (cachePeriodo.promessa === promessa) {
      cachePeriodo = { chave: null, quando: 0, promessa: null };
    }
  });

  return promessa;
}

// ==========================================
// 4. MOTOR DE CÁLCULO FINANCEIRO
// ==========================================
async function calcularFinancas() {
  const minhaBusca = ++buscaAtual; // só a busca mais recente pode atualizar a tela
  financeList.innerHTML = "<p style='color: #888; text-align: center; padding: 20px;'>A calcular finanças...</p>";
  totCortes.textContent = "...";
  totValor.textContent = "...";

  const start = dateStart.value;
  const end = dateEnd.value;

  if (!start || !end) return;

  try {
    // 🔥 ECONOMIA DE LEITURAS: busca só o período escolhido e reaproveita ao trocar de barbeiro
    const docsDoPeriodo = await buscarAgendamentosDoPeriodo(start, end);
    if (minhaBusca !== buscaAtual) return; // chegou uma busca mais nova: descarta esta
    
    let agendamentosValidos = [];
    let valorAcumulado = 0;

    docsDoPeriodo.forEach(app => {
      if (
        app.status === "completed" &&
        app.date >= start &&
        app.date <= end &&
        (profSelecionadoAtual === "todos" || app.professionalId === profSelecionadoAtual)
      ) {
        agendamentosValidos.push(app);
        const preco = parseFloat(app.servicePrice) || 0;
        valorAcumulado += preco;
      }
    });

    agendamentosValidos.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return String(b.startTime).localeCompare(String(a.startTime));
    });

    totCortes.textContent = agendamentosValidos.length;
    totValor.textContent = `R$ ${valorAcumulado.toFixed(2).replace('.', ',')}`;

    // 🔥 COMISSÃO: Mostra card só quando filtra por colaborador específico (não dono)
    const cardComissaoEl = document.getElementById("cardComissao");
    const profConfig = configProfissionais.find(p => p.id === profSelecionadoAtual);
    const isColaborador = profConfig && profConfig.commission !== undefined;

    if (cardComissaoEl) {
      if (isColaborador && profSelecionadoAtual !== "todos") {
        const percentual = profConfig.commission !== undefined ? profConfig.commission : 60;
        const valorComissao = valorAcumulado * (percentual / 100);
        const valorRestante = valorAcumulado - valorComissao;

        document.getElementById("comissaoNome").textContent = profConfig.name;
        document.getElementById("comissaoPercent").textContent = `${percentual}%`;
        document.getElementById("comissaoBruto").textContent = `R$ ${valorAcumulado.toFixed(2).replace(".", ",")}`;
        document.getElementById("comissaoValor").textContent = `R$ ${valorComissao.toFixed(2).replace(".", ",")}`;
        document.getElementById("comissaoRestante").textContent = `R$ ${valorRestante.toFixed(2).replace(".", ",")}`;
        cardComissaoEl.style.display = "flex";
        cardComissaoEl.style.flexDirection = "column";
      } else {
        cardComissaoEl.style.display = "none";
      }
    }

    financeList.innerHTML = "";

    if (agendamentosValidos.length === 0) {
      financeList.innerHTML = "<p style='color: #888; text-align: center; padding: 40px 20px;'>Nenhum serviço finalizado neste período.</p>";
      return;
    }

    agendamentosValidos.forEach(app => {
      const item = document.createElement("div");
      
      item.style.background = "#161616";
      item.style.border = "1px solid #2a2a2a";
      item.style.borderRadius = "16px";
      item.style.padding = "20px";
      item.style.marginBottom = "16px";
      item.style.boxShadow = "0 4px 15px rgba(0,0,0,0.2)";

      const dataFormatada = app.date.split("-").reverse().join("/");
      const profName = (app.professionalId || "desconhecido").charAt(0).toUpperCase() + (app.professionalId || "").slice(1);
      const precoFormatado = parseFloat(app.servicePrice || 0).toFixed(2).replace('.', ',');

      item.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #222; padding-bottom: 12px; margin-bottom: 12px;">
          <div style="color: #e0b976; font-weight: 600; font-size: 14px;">📅 ${dataFormatada} às ${app.startTime}</div>
          <div style="background: rgba(224,185,118,0.1); color: #e0b976; padding: 4px 10px; border-radius: 8px; font-size: 11px; text-transform: uppercase;">${profName}</div>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            <div style="color: #fff; font-weight: bold; font-size: 16px; margin-bottom: 4px;">${app.clientName || 'Sem Nome'}</div>
            <div style="color: #888; font-size: 13px;">✂️ ${app.serviceName || 'Serviço'}</div> 
          </div>
          <div style="font-size: 20px; font-weight: bold; color: #fff;">
            R$ ${precoFormatado}
          </div>
        </div>
      `;
      financeList.appendChild(item);
    });

  } catch (error) {
    if (minhaBusca !== buscaAtual) return;
    console.error("Erro ao buscar dados financeiros:", error);
    financeList.innerHTML = `<p style='color: #ff5555; text-align: center;'>Erro: ${error.message}</p>`;
  }
}