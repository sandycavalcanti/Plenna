import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRenderer } from './helpers/componentRenderer.mjs';
const native = Object.fromEntries(
  ['View', 'Text', 'Pressable', 'ActivityIndicator', 'TouchableOpacity'].map(
    (k) => [k, k],
  ),
);
native.StyleSheet = { create: (v) => v };
const text = (n) =>
  n == null || typeof n === 'boolean'
    ? ''
    : typeof n === 'object'
      ? (n.props?.children ?? []).map(text).join('')
      : String(n);
const row = (revisao, planejamento) => ({
  versaoContrato: 1,
  compraId: 1,
  revisao,
  criadaEm: '2026-10-25T09:00:00Z',
  respostas: { planejamento },
  itens: [{ itemId: 10, planejamento }],
  eventosPosteriores: [],
  atualidade: revisao === 2 ? 'VIGENTE' : 'DESATUALIZADA',
});
function history({ fail = false, malformed = false } = {}) {
  const c = new AbortController();
  const calls = [];
  const r = createRenderer({
    'react-native': native,
    '../../api/client': {
      apiClient: {
        get: async (url, config) => {
          calls.push({ url, config });
          if (fail) throw Error('NETWORK');
          return {
            data: {
              versaoContrato: 1,
              compraId: malformed ? 99 : 1,
              revisoes: config.params.antes ? [row(1, 'NAO')] : [row(2, 'SIM')],
              proximaAntes: config.params.antes ? null : 2,
            },
          };
        },
      },
    },
    '../../api/tokenStorage': {
      tokenStorage: {
        captureSession: async () => ({ id: 4, signal: c.signal }),
        assertSession() {
          if (c.signal.aborted) throw Error('SESSION');
        },
      },
    },
  });
  r.mount(
    r.load('src/components/PurchaseComponents/HistoricoContexto.js').default,
    { compraId: 1, revisao: 2 },
  );
  return { r, c, calls };
}
test('history presents current and older answers separately, paginates and clears on logout', async () => {
  const { r, c, calls } = history();
  await r.flush();
  assert.ok(
    r.nodes((n) => n.type === 'Text' && text(n) === 'Atual').length,
  );
  r.nodes(
    (n) => n.type === 'Pressable' && text(n) === 'Ver revisões anteriores',
  )[0].props.onPress();
  await r.flush();
  assert.ok(
    r.nodes((n) => n.type === 'Text' && text(n) === 'Anterior')
      .length,
  );
  r.nodes(
    (n) => n.type === 'Pressable' && n.props.accessibilityLabel?.includes('Anterior'),
  )[0].props.onPress();
  await r.flush();
  assert.ok(
    r.nodes(
      (n) => n.type === 'Text' && text(n).includes('Não planejada'),
    ).length,
  );
  assert.equal(calls[1].config.params.antes, 2);
  assert.equal(calls[0].config.usageMonitoringSessionId, 4);
  c.abort();
  await r.flush();
  assert.equal(
    r.nodes((n) => n.type === 'Text' && text(n).startsWith('Revisão ')).length,
    0,
  );
  r.unmount();
});
for (const opts of [{ fail: true }, { malformed: true }])
  test(
    'history fails closed without inventing revisions ' + JSON.stringify(opts),
    async () => {
      const { r } = history(opts);
      await r.flush();
      assert.ok(r.nodes((n) => n.props.accessibilityRole === 'alert').length);
      assert.equal(
        r.nodes((n) => n.type === 'Text' && text(n).startsWith('Revisão '))
          .length,
        0,
      );
      r.unmount();
    },
  );
test('classification badge clearly identifies a voluntary label and updates in both directions', async () => {
  const r = createRenderer({ 'react-native': native });
  const C = r.load(
    'src/components/PurchaseComponents/PurchaseItem/index.js',
  ).default;
  const purchase = {
    compra_id: 1,
    compra_status: 'CONFIRMADA',
    compra_classificacao: 'IMPULSIVA',
    compra_horario: '2026-10-15T12:00:00Z',
    compra_valor: 100,
    tb_compra_item: [],
  };
  r.mount(C, { purchase });
  await r.flush();
  assert.ok(
    r.nodes(
      (n) => n.type === 'Text' && text(n) === 'Sua classificação: Impulsiva',
    ).length,
  );
  r.update({
    purchase: { ...purchase, compra_classificacao: 'NAO_IMPULSIVA' },
  });
  await r.flush();
  assert.ok(
    r.nodes(
      (n) =>
        n.type === 'Text' && text(n) === 'Sua classificação: Não impulsiva',
    ).length,
  );
  r.update({ purchase });
  await r.flush();
  assert.ok(
    r.nodes(
      (n) => n.type === 'Text' && text(n) === 'Sua classificação: Impulsiva',
    ).length,
  );
  r.update({ purchase, resumo: { classificacao: 'NAO_IMPULSIVA' } });
  await r.flush();
  assert.ok(
    r.nodes(
      (n) =>
        n.type === 'Text' && text(n) === 'Sua classificação: Não impulsiva',
    ).length,
  );
  r.unmount();
});
test('purchase list limits the banner to specific filters and preserves the selected period', () => {
  const source = readFileSync(
    new URL('../src/pages/PurchasesScreen/index.js', import.meta.url),
    'utf8',
  );
  const itemSource = readFileSync(
    new URL('../src/components/PurchaseComponents/PurchaseItem/index.js', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(source, /Limpar filtro/);
  const predicate = source.match(/const temFiltroAnaliticoEspecifico = ([\s\S]*?);/)?.[1];
  assert.ok(predicate);
  const hasSpecificFilter = new Function('filtroConsumo', 'return ' + predicate);
  assert.equal(hasSpecificFilter({ periodo: '2026-11', timezone: 'America/Sao_Paulo' }), false);
  for (const filter of [{ categoriaId: 2 }, { grupoCategoria: 'SEM' }, { classificacao: 'PENDENTE' }, { pagamento: 'SEM' }]) {
    assert.equal(hasSpecificFilter({ periodo: '2026-11', ...filter }), true);
  }
  assert.match(source, /temFiltroAnaliticoEspecifico && <View style=\{styles.analysisFilterBanner\}/);
  const clear = source.match(/styles\.analysisFilterAction\} onPress=\{\(\) => \{([\s\S]*?)\}\}>/)?.[1];
  assert.ok(clear);
  assert.match(clear, /filtroConsumo: undefined/);
  assert.doesNotMatch(clear, /setFiltros/);
   assert.match(source, /comprasPeriodo\(\s*eligiblePurchases\s*,\s*filtroConsumo\s*\)/);
  assert.doesNotMatch(source, /mostrarOcultas|Compras ocultas|Voltar às compras visíveis/);
  assert.match(source, /summaries\[purchase\.compra_id\]\?\.oculto === true/);
  assert.match(source, /filter\(i => !resumos\[c\.compra_id\]\?\.itensOcultos\?\.includes\(i\.compra_item_id\)\)/);
  assert.match(itemSource, /const visibleItems = useMemo\(\(\) => \(purchase\.tb_compra_item \|\| \[\]\)\.filter\(item => item\.compra_item_ativo !== 0 && !resumo\?\.itensOcultos\?\.includes\(item\.compra_item_id\)\)/);
  assert.match(itemSource, /visibleItems\.length > 0 \? visibleItems\.map\(item/);
  assert.doesNotMatch(itemSource, /mostrarOcultas|Itens ocultos|Voltar aos itens visíveis/);
});
