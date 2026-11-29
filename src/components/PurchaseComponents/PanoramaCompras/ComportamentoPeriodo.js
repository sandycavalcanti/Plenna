import React from 'react';
import { Text, View } from 'react-native';
import { s } from './DetalhesPeriodo.styles';

const moeda = cents => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 3 });
const dia = instant => new Date(instant).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const intervalo = j => `${dia(j.inicio)} a ${dia(new Date(Date.parse(j.fimExclusivo) - 1).toISOString())}`;
export default function ComportamentoPeriodo({ dados }) {
  if (!dados) return null;
  const r = dados.recorrencias, c = dados.comparacao;
  const diferenca = c.frequencia?.diferenca;
  const temComparacao = c.disponibilidade === 'DISPONIVEL' && c.anterior && c.atual && Number.isFinite(diferenca);
  return <>
    {r.comprasVinculadas > 0 && <View style={s.section}>
      <Text accessibilityRole="header" style={s.title}>Vínculos registrados</Text>
      <Text style={s.body}>
        {r.comprasVinculadas} {r.comprasVinculadas === 1 ? 'compra vinculada' : 'compras vinculadas'} a {r.vinculosDistintos} {r.vinculosDistintos === 1 ? 'recorrência' : 'recorrências'} no período.
      </Text>
    </View>}
    {temComparacao && <View style={s.section}>
      <Text accessibilityRole="header" style={s.title}>Comparação entre períodos</Text>
      <Text style={s.caption}>Intervalos comparados: {intervalo(c.anterior)} e {intervalo(c.atual)}.</Text>
      <Text style={s.body}>{diferenca === 0 ? 'Mesma quantidade de compras nos intervalos comparáveis.' : `${Math.abs(diferenca)} ${Math.abs(diferenca) === 1 ? 'compra' : 'compras'} ${diferenca > 0 ? 'a mais' : 'a menos'} nos intervalos comparáveis.`}</Text>
      {c.medianaCentavos ? <><Text style={s.body}>Mediana por compra de {moeda(c.medianaCentavos.anterior)} no intervalo anterior e {moeda(c.medianaCentavos.atual)} no atual.</Text>
        <Text style={s.caption}>A mediana mostra o valor central das compras registradas em cada intervalo.</Text></>
        : <Text style={s.caption}>Os valores registrados não permitem comparar a mediana por compra.</Text>}
    </View>}
  </>;
}
