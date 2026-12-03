export const CAT_ENTRADA = {
  contribuicao: 'Contribuição mensal',
  extra: 'Depósito extra',
  rendimento: 'Rendimento',
  presente: 'Presente recebido',
  reembolso: 'Reembolso',
  outros: 'Outros',
};

export const CAT_SAIDA = {
  alimentacao: 'Alimentação',
  viagem: 'Viagem',
  casa: 'Casa',
  transporte: 'Transporte',
  lazer: 'Lazer',
  presentes: 'Presentes',
  compras: 'Compras',
  emergencia: 'Emergência',
  investimentos: 'Investimentos',
  contas: 'Contas',
  outros: 'Outros',
};

export const CAT_COR = {
  alimentacao: '#D4883A', viagem: '#3E86B5', casa: '#7A6AB8', transporte: '#5F8F4E',
  lazer: '#C9568A', presentes: '#B8564A', compras: '#8C6D3F', emergencia: '#A33B3B',
  investimentos: '#2F7F73', contas: '#6B7680', outros: '#9AA39E',
};

// Categorias que entram no plano de contribuição (planejado x realizado)
export const CAT_DEPOSITO = ['contribuicao', 'extra'];

// Gastos "ajustáveis", usados nas sugestões de economia
export const DISCRICIONARIAS = ['lazer', 'compras', 'alimentacao', 'presentes', 'viagem'];

export const DIVISAO = {
  igual: '50% para cada',
  proporcional: 'Proporcional à contribuição',
  wrancler: '100% Wrancler',
  jenifer: '100% Jenifer',
  custom: 'Divisão personalizada',
};

export const TIPO_META = {
  viagem: 'Viagem',
  moto: 'Comprar uma moto',
  casamento: 'Casamento',
  casa: 'Montar a casa',
  reserva: 'Reserva de emergência',
  computador: 'Comprar computador',
  investimento: 'Investimento',
  outros: 'Outros',
};

export const STATUS_META = { ativa: 'Ativa', pausada: 'Pausada', concluida: 'Concluída' };

export const catLabel = (tipo, cat) => (tipo === 'entrada' ? CAT_ENTRADA : CAT_SAIDA)[cat] || cat;
