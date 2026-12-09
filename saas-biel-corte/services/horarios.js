// 🕐 HORÁRIO DE FUNCIONAMENTO POR BARBEIRO — usado pelo site do cliente e pelo painel.
//
// Fica no documento da barbearia (tenants/<id>), campo hoursByProf (o gestor define em ⚙️ Config):
//   hoursByProf: {
//     helio: {
//       week:  { "0": ["09:00-12:00"], "1": [], "2": ["09:00-12:00", "14:00-19:00"], ... },  // 0 = domingo ... 6 = sábado
//       dates: { "2026-12-21": ["09:00-12:00", "14:00-19:00"], "2026-12-25": [] },          // datas especiais
//       interval: 60                                                                         // 0 = segue a duração do serviço
//     }
//   }
// Lista vazia = fechado. Barbeiro sem horário próprio segue a regra da barbearia:
// closedDays (ex.: segunda) + workingHoursByDay (ex.: domingo até 12h) + workingHours.

const PERIODO = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;

function periodosValidos(lista) {
  return Array.isArray(lista) && lista.every(p => typeof p === "string" && PERIODO.test(p));
}

// Regra da barbearia para um dia da semana (0 = domingo ... 6 = sábado) — a mesma que o site já usava
export function horarioDaLojaNoDiaDaSemana(cfg, dia) {
  if ((cfg.closedDays || []).map(Number).includes(Number(dia))) return [];
  const doDia = cfg.workingHoursByDay ? cfg.workingHoursByDay[String(dia)] : null;
  if (doDia) return Array.isArray(doDia) ? doDia : [];
  return Array.isArray(cfg.workingHours) ? cfg.workingHours : [];
}

// Períodos de atendimento de um barbeiro numa data ("2026-12-21"). [] = fechado.
// cfg = { hoursByProf, workingHours, workingHoursByDay, closedDays }
export function horariosDoDia(cfg, profId, dateStr) {
  const h = cfg.hoursByProf && profId ? cfg.hoursByProf[profId] : null;
  if (h && h.dates && dateStr && Object.prototype.hasOwnProperty.call(h.dates, dateStr) && periodosValidos(h.dates[dateStr])) {
    return h.dates[dateStr];
  }
  const dia = new Date(dateStr + "T12:00:00").getDay();
  if (h && h.week && periodosValidos(h.week[String(dia)])) return h.week[String(dia)];
  return horarioDaLojaNoDiaDaSemana(cfg, dia);
}

// De quantos em quantos minutos começam os horários do barbeiro. null = segue a duração do serviço.
export function intervaloDoBarbeiro(hoursByProf, profId) {
  const h = hoursByProf && profId ? hoursByProf[profId] : null;
  const n = Number(h && h.interval);
  return n > 0 ? n : null;
}
