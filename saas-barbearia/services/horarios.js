// 🕐 HORÁRIO DE FUNCIONAMENTO POR BARBEIRO — usado pelo site do cliente e pelo painel.
//
// Fica no documento da barbearia (tenants/<id>), campo hoursByProf:
//   hoursByProf: {
//     guilherme: {
//       week:  { "0": [], "1": ["09:00-12:00", "14:00-19:00"], ... "6": [...] },  // 0 = domingo ... 6 = sábado
//       dates: { "2026-12-24": ["09:00-12:00"], "2026-12-25": [] },              // datas especiais
//       interval: 60                                                              // 0 = segue a duração do serviço
//     }
//   }
// Lista vazia = fechado. Barbeiro sem configuração continua com o horário geral (workingHours).

const PERIODO = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;

function periodosValidos(lista) {
  return Array.isArray(lista) && lista.every(p => typeof p === "string" && PERIODO.test(p));
}

// Períodos de atendimento de um barbeiro numa data ("2026-12-24"). [] = fechado.
export function horariosDoDia(hoursByProf, workingHours, profId, dateStr) {
  const h = hoursByProf && profId ? hoursByProf[profId] : null;
  if (h && h.dates && dateStr && Object.prototype.hasOwnProperty.call(h.dates, dateStr) && periodosValidos(h.dates[dateStr])) {
    return h.dates[dateStr];
  }
  if (h && h.week && dateStr) {
    const dia = String(new Date(dateStr + "T12:00:00").getDay());
    if (periodosValidos(h.week[dia])) return h.week[dia];
  }
  return periodosValidos(workingHours) ? workingHours : [];
}

// De quantos em quantos minutos começam os horários do barbeiro. null = segue a duração do serviço.
export function intervaloDoBarbeiro(hoursByProf, profId, intervaloGeral) {
  const h = hoursByProf && profId ? hoursByProf[profId] : null;
  if (h && h.interval !== undefined && h.interval !== null && h.interval !== "") {
    const n = Number(h.interval);
    return n > 0 ? n : null;
  }
  const g = Number(intervaloGeral);
  return g > 0 ? g : null;
}
