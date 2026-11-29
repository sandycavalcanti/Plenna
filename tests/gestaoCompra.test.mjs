import test from 'node:test';
import assert from 'node:assert/strict';
import {
  criarGravadorEvento,
  confirmarOperacoesRecuperadas,
  moedaParaCentavos,
  dataEfetiva,
  mensagemGestao,
} from '../src/services/gestaoCompraService.js';

import { createRenderer } from './helpers/componentRenderer.mjs';
const text = (n) =>
  n == null || typeof n === 'boolean'
    ? ''
    : typeof n === 'object'
      ? (n.props?.children ?? []).map(text).join('')
      : String(n);
function session() {
  const c = new AbortController();
  const s = { id: 1, signal: c.signal };
  return {
    s,
    c,
    storage: {
      captureSession: async () => s,
      assertSession() {
        if (c.signal.aborted) throw Error('SESSION');
      },
    },
  };
}
const body = {
  versaoContrato: 1,
  revisaoEsperada: 0,
  tipo: 'REEMBOLSO',
  valorCentavos: 1000,
  dataEfetiva: null,
};
const ack = (b) => ({
  data: {
    versaoContrato: 1,
    compraId: 1,
    persistido: true,
    evento: {
      id: 8,
      operacaoId: b.operacaoId,
      revisao: b.revisaoEsperada + 1,
      tipo: b.tipo,
      itemId: b.itemId ?? null,
      dataEfetiva: b.dataEfetiva,
      corrigeEventoId: b.corrigeEventoId ?? null,
      anulado: b.anulado ?? false,
      dados: b,
    },
  },
});
test('lost acknowledgement survives reopening and revision refresh without duplicate operation', async () => {
  const { storage } = session(),
    writes = [];
  let fail = true;
  const options = {
    storage,
    compraId: 1,
    uuid: () => String(writes.length),
    client: {
      post: async (u, b) => {
        writes.push(b);
        if (fail) {
          fail = false;
          throw Error('Network Error');
        }
        return ack(b);
      },
    },
  };
  await assert.rejects(criarGravadorEvento(options)(body));
  const result = await criarGravadorEvento(options)({
    ...body,
    revisaoEsperada: 1,
  });
  assert.equal(result.persistido, true);
  assert.equal(writes[0].operacaoId, writes[1].operacaoId);
  assert.equal(writes[1].revisaoEsperada, 0);
});
test('unexpected API acknowledgement is not success and retry preserves identity', async () => {
  const { storage } = session(),
    writes = [];
  let valid = false;
  const save = criarGravadorEvento({
    storage,
    compraId: 1,
    uuid: () => String(writes.length),
    client: {
      post: async (u, b) => {
        writes.push(b);
        return valid ? ack(b) : { data: { persistido: true } };
      },
    },
  });
  await assert.rejects(save(body), /não confirmou/);
  valid = true;
  await save(body);
  assert.equal(writes[0].operacaoId, writes[1].operacaoId);
});
test('history recovery recognizes confirmed operation and clears uncertain intent', async () => {
  const { storage, s } = session();
  const save = criarGravadorEvento({
    storage,
    compraId: 1,
    uuid: () => 'same',
    client: {
      post: async () => {
        throw Error('Network Error');
      },
    },
  });
  await assert.rejects(save(body));
  assert.equal(
    confirmarOperacoesRecuperadas(s, 2, [{ operacaoId: 'same' }]),
    0,
  );
  assert.equal(
    confirmarOperacoesRecuperadas(s, 1, [{ operacaoId: 'same' }]),
    1,
  );
  assert.equal(
    confirmarOperacoesRecuperadas(s, 1, [{ operacaoId: 'same' }]),
    0,
  );
});
test('session revocation after response never confirms to another user', async () => {
  const { storage, c } = session();
  const save = criarGravadorEvento({
    storage,
    compraId: 1,
    uuid: () => 'one',
    client: {
      post: async (u, b) => {
        c.abort();
        return ack(b);
      },
    },
  });
  await assert.rejects(save(body), /SESSION/);
});
test('known revision conflict permits a fresh operation after reload', async () => {
  const { storage } = session(),
    writes = [];
  const save = criarGravadorEvento({
    storage,
    compraId: 1,
    uuid: () => String(writes.length),
    client: {
      post: async (u, b) => {
        writes.push(b);
        if (writes.length === 1) throw { response: { status: 409 } };
        return ack(b);
      },
    },
  });
  await assert.rejects(save(body));
  await save({ ...body, revisaoEsperada: 3 });
  assert.notEqual(writes[0].operacaoId, writes[1].operacaoId);
  assert.equal(writes[1].revisaoEsperada, 3);
});
test('money and civil dates reject ambiguous or invented values', () => {
  assert.equal(moedaParaCentavos('12,35'), 1235);
  assert.equal(moedaParaCentavos('R$ 1.234,56'), 123456);
  for (const x of ['-1', 'NaN', '0', '12.345'])
    assert.equal(moedaParaCentavos(x), null);
  assert.equal(dataEfetiva(''), null);
  assert.equal(dataEfetiva('23/10/2026'), '2026-10-23');
  assert.throws(() => dataEfetiva('31/02/2026'));
});
test('errors distinguish authentication, validation, unavailable structures and network', () => {
  assert.match(
    mensagemGestao({ response: { status: 401 } }),
    /Entre novamente/,
  );
  assert.match(
    mensagemGestao({
      response: { status: 422, data: { message: 'Confira a quantidade.' } },
    }),
    /quantidade/,
  );
  assert.match(mensagemGestao({ response: { status: 503 } }), /ambiente/);
  assert.match(
    mensagemGestao(Error('Network Error')),
    /escolhas foram mantidas/,
  );
});

const native = Object.fromEntries(
  [
    'Modal',
    'View',
    'Text',
    'Pressable',
    'TouchableOpacity',
    'ScrollView',
    'TextInput',
    'ActivityIndicator',
    'KeyboardAvoidingView',
  ].map((k) => [k, k]),
);
native.StyleSheet = { create: (v) => v };
function sheet({ action, item, fail = false, eventos = [], compra = {}, eventoInicial = null,
  resumo, networkAfterWrite = false, conflict = false } = {}) {
  const { storage } = session();
  const callbacks = [];
  const history = [...eventos];
  let writes = [],
    rev = eventos.reduce((latest, event) => Math.max(latest, event.revisao ?? 0), 0),
    nextOperation = 0;
  const r = createRenderer({
    'react-native': native,
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    'expo-crypto': { randomUUID: () => 'op-' + ++nextOperation },
    '../../api/tokenStorage': { tokenStorage: storage },
    '../CustomButton': { __esModule:true, default:props=>({type:'Pressable',props:{...props,children:[props.title]}}) },
    '../../api/client': {
      apiClient: {
        get: async () => ({
          data: {
            versaoContrato: 1,
            compraId: 1,
            disponivel: true,
            revisao: rev,
            eventos: history,
            resumo,
          },
        }),
        post: async (u, b) => {
          writes.push(b);
          if (fail) throw Error('Network Error');
          const persisted = history.find(event => event.operacaoId === b.operacaoId);
          if (persisted) return { data: { ...ack(b).data, evento: persisted } };
          if (conflict && writes.length === 1) {
            rev++;
            throw { response: { status: 409 } };
          }
          rev++;
          const response = ack(b);
          history.push(response.data.evento);
          if (networkAfterWrite && writes.length === 1) {
            throw Error('Network Error');
          }
          return response;
        },
      },
    },
    '../CustomButton': {
      __esModule: true,
      default: ({ title, ...props }) => r.React.createElement('Button', props, title),
    },
  });
  r.mount(
    r.load('src/components/PurchaseComponents/GerenciarCompra.js').default,
    {
      compra: { compra_id: 1, compra_status: 'CONFIRMADA', ...compra },
      item,
      acaoInicial: action,
      eventoInicial,
      onClose() { callbacks.push('close'); r.unmount(); },
      onSaved() { callbacks.push('saved'); },
    },
  );
  return {
    r,
    writes,
    history,
    callbacks,
    press(label, predicate = () => true) {
      const n = r.nodes((n) => n.props.onPress && predicate(n) && text(n) === (label === 'Confirmar registro' ? {DEVOLUCAO: 'Registrar devolução', REEMBOLSO: 'Registrar reembolso', CANCELAMENTO: 'Registrar cancelamento', CLASSIFICACAO: 'Salvar classificação'}[action] : label.replace(' do registro', '')))[0];
      assert.ok(n, label);
      n.props.onPress();
    },
  };
}
test('correção preenche valor e data; anulação mantém o evento e usa confirmação própria', async () => {
  const original = {id: 8, itemId: null, tipo: 'REEMBOLSO', dados: {valorCentavos: 1250}, dataEfetiva: '2026-10-31'};
  const s = sheet({eventoInicial: original, eventos: [original], compra: {compra_valor: '100.00'}});
  await s.r.flush();
  assert.equal(s.r.nodes(n => n.props.accessibilityLabel === 'Valor reembolsado')[0].props.value, 'R$ 12,50');
  assert.ok(s.r.nodes(n => n.type === 'Text' && text(n) === '31/10/2026').length);
  s.r.nodes(n => n.props.accessibilityRole === 'checkbox')[0].props.onPress(); await s.r.flush();
  s.press('Confirmar anulação'); await s.r.flush();
  assert.equal(s.writes[0].corrigeEventoId, 8);
  assert.equal(s.writes[0].anulado, true);
  assert.equal(s.writes[0].valorCentavos, 1250);
  assert.deepEqual(original.dados, {valorCentavos: 1250});
  s.r.unmount();
});
test('salvar correção acrescenta evento com escopo e valor revisado', async () => {
  const original = {id: 9, itemId: null, tipo: 'REEMBOLSO', dados: {valorCentavos: 1000}, dataEfetiva: null};
  const s = sheet({eventoInicial: original, eventos: [original], compra: {compra_valor: '100.00'}});
  await s.r.flush();
  s.r.nodes(n => n.props.accessibilityLabel === 'Valor reembolsado')[0].props.onChangeText('15,00');
  await s.r.flush(); s.press('Salvar correção'); await s.r.flush();
  assert.equal(s.writes[0].corrigeEventoId, 9);
  assert.equal(s.writes[0].anulado, false);
  assert.equal(s.writes[0].valorCentavos, 1500);
  assert.equal(s.writes[0].itemId, undefined);
  assert.equal(original.dados.valorCentavos, 1000);
  s.r.unmount();
});
test('reembolso integral usa somente o saldo restante e não envia novo discriminador', async () => {
  const s = sheet({action: 'REEMBOLSO', compra: {compra_valor: '100.00'}, eventos: [{id: 1, tipo: 'REEMBOLSO', dados: {valorCentavos: 2500}}]});
  await s.r.flush();
  assert.equal(s.r.nodes(n => n.props.accessibilityLabel === 'Valor reembolsado')[0].props.value, 'R$ 75,00');
  s.press('Registrar reembolso'); await s.r.flush();
  assert.equal(s.writes[0].valorCentavos, 7500);
  assert.equal(s.writes[0].tipo, 'REEMBOLSO');
  assert.equal(s.writes[0].tipoReembolso, undefined);
  s.r.unmount();
});
test('reembolso de item manual preenche o teto da linha e permite editar para parcial sem quantidade', async () => {
  const item = { compra_item_id: 9, compra_item_nome: 'Livro', compra_item_quantidade: null, compra_item_valor: '40.00' };
  const s = sheet({action: 'REEMBOLSO', item, compra: {compra_valor: '100.00', compra_email: false}});
  const input = () => s.r.nodes(n => n.props.accessibilityLabel === 'Valor reembolsado')[0];
  await s.r.flush();
  assert.equal(input().props.value, 'R$ 40,00');
  input().props.onChangeText('15,00');
  await s.r.flush();
  s.press('Registrar reembolso');
  await s.r.flush();
  assert.equal(s.writes[0].valorCentavos, 1500);
  assert.equal(s.writes[0].itemId, 9);
  assert.equal(s.writes[0].dataEfetiva, null);
  assert.equal(s.writes[0].quantidade, undefined);
  s.r.unmount();
});
test('preço unitário de item de e-mail sem quantidade não preenche um total presumido', async () => {
  const item = { compra_item_id: 9, compra_item_quantidade: null, compra_item_valor: '40.00' };
  const s = sheet({action: 'REEMBOLSO', item, compra: {compra_valor: '100.00', compra_email: true}});
  await s.r.flush();
  assert.equal(s.r.nodes(n => n.props.accessibilityLabel === 'Valor reembolsado')[0].props.value, '');
  s.r.unmount();
});

for (const [label, reason] of [
  ['Registro duplicado', 'DUPLICADO'],
  ['Registro incorreto', 'INCORRETO'],
  ['Compra ou item não realizado', 'NAO_REALIZADA'],
  ['Outro motivo', 'OUTRO'],
])
  test('deletion requires explicit reason: ' + reason, async () => {
    const s = sheet({ action: 'EXCLUSAO_REGISTRO' });
    await s.r.flush();
    s.press('Confirmar exclusão do registro');
    await s.r.flush();
    assert.equal(s.writes.length, 0);
    s.press(label);
    await s.r.flush();
    s.press('Confirmar exclusão do registro');
    await s.r.flush();
    assert.equal(s.writes[0].motivo, reason);
    assert.equal(s.writes[0].dataEfetiva, null);
    s.r.unmount();
  });
test('full return sends only the selected item without quantity or refund', async () => {
  for (const quantidade of [null, 3]) {
    const item = { compra_item_id: 9, compra_item_nome: 'Livro', compra_item_quantidade: quantidade, compra_item_valor: '10.00' };
    const s = sheet({ action: 'DEVOLUCAO', item, compra: { tb_compra_item: [item, { compra_item_id: 10 }] } });
    await s.r.flush();
    assert.ok(s.r.nodes(n => n.type === 'Text' && n.props.children.includes('Valor do item')).length);
    assert.equal(s.r.nodes(n => /quantidade/i.test(n.props.accessibilityLabel || '')).length, 0);
    s.press('Confirmar registro');
    await s.r.flush();
    assert.equal(s.writes.length, 1);
    assert.equal(s.writes[0].tipo, 'DEVOLUCAO');
    assert.equal(s.writes[0].itemId, 9);
    assert.equal(Object.hasOwn(s.writes[0], 'quantidade'), false);
    assert.equal(Object.hasOwn(s.writes[0], 'valorCentavos'), false);
    s.r.unmount();
  }
});

test('máscara permite colar, editar e apagar; bloqueia reembolso além do saldo', async () => {
  const s = sheet({ action: 'REEMBOLSO', compra: { compra_valor: '100.00' }, eventos: [{ id: 1, tipo: 'REEMBOLSO', dados: { valorCentavos: 7500 }, itemId: null }] });
  await s.r.flush();
  const input = () => s.r.nodes(n => n.props.accessibilityLabel === 'Valor reembolsado')[0];
  input().props.onChangeText('R$ 1.234,56');
  await s.r.flush();
  assert.equal(input().props.value, 'R$ 1.234,56');
  s.press('Confirmar registro');
  await s.r.flush();
  assert.equal(s.writes.length, 0);
  input().props.onChangeText('');
  await s.r.flush();
  assert.equal(input().props.value, '');
  input().props.onChangeText('25,00');
  await s.r.flush();
  s.press('Confirmar registro');
  await s.r.flush();
  assert.equal(s.writes[0].valorCentavos, 2500);
  s.r.unmount();
});

test('voltar da exclusão não envia operação e cancelamento não envia valor', async () => {
  const s = sheet({ action: 'EXCLUSAO_REGISTRO' });
  await s.r.flush();
  s.press('Voltar às opções');
  await s.r.flush();
  assert.equal(s.writes.length, 0);
  s.r.unmount();
  const cancel = sheet({ action: 'CANCELAMENTO' });
  await cancel.r.flush();
  assert.equal(cancel.r.nodes(n => n.type === 'Text' && text(n) === 'Compra inteira').length, 0);
  cancel.press('Confirmar registro');
  await cancel.r.flush();
  assert.equal(cancel.writes[0].tipo, 'CANCELAMENTO');
  assert.equal(cancel.writes[0].valorCentavos, undefined);
  assert.equal(cancel.writes[0].dataEfetiva, null);
  cancel.r.unmount();
});
test('failed refund preserves entered amount and form', async () => {
  const s = sheet({ action: 'REEMBOLSO', fail: true });
  await s.r.flush();
  s.r
    .nodes((n) => n.props.accessibilityLabel === 'Valor reembolsado')[0]
    .props.onChangeText('35,50');
  await s.r.flush();
  s.press('Confirmar registro');
  await s.r.flush();
  assert.equal(
    s.r.nodes((n) => n.props.accessibilityLabel === 'Valor reembolsado')[0]
      .props.value,
    'R$ 35,50',
  );
  assert.equal(s.writes[0].valorCentavos, 3550);
  assert.ok(s.r.nodes((n) => n.props.accessibilityRole === 'alert').length);
  s.r.unmount();
});
for (const [label, value] of [
  ['Impulsiva', 'IMPULSIVA'],
  ['Não impulsiva', 'NAO_IMPULSIVA'],
  ['Prefiro não classificar', 'PREFIRO_NAO_CLASSIFICAR'],
])
  test('voluntary classification ' + value, async () => {
    const s = sheet({ action: 'CLASSIFICACAO' });
    await s.r.flush();
    s.press(label);
    await s.r.flush();
    s.press('Confirmar registro');
    await s.r.flush();
    assert.equal(s.writes[0].classificacao, value);
    assert.equal(s.writes[0].tipo, 'CLASSIFICACAO');
    assert.equal(s.writes.length, 1);
    assert.deepEqual(s.callbacks, ['saved', 'close']);
  });
test('revisão direta preenche a classificação vigente e salva com a revisão esperada', async () => {
  const s = sheet({ action: 'CLASSIFICACAO', resumo: { classificacao: 'IMPULSIVA' },
    eventos: [{ id: 5, revisao: 3, tipo: 'CLASSIFICACAO', dados: { classificacao: 'IMPULSIVA' } }] });
  await s.r.flush();
  assert.equal(text(s.r.nodes(n => n.props.accessibilityRole === 'radio' && n.props.accessibilityState.checked)[0]), 'Impulsiva');
  s.press('Não impulsiva');
  await s.r.flush();
  s.press('Salvar classificação');
  await s.r.flush();
  assert.equal(s.writes.length, 1);
  assert.equal(s.writes[0].revisaoEsperada, 3);
  assert.equal(s.writes[0].classificacao, 'NAO_IMPULSIVA');
  assert.equal(s.writes[0].corrigeEventoId, undefined);
  assert.deepEqual(s.callbacks, ['saved', 'close']);
});
test('gerenciamento aberto explicitamente mantém o menu após classificar', async () => {
  const s = sheet();
  const hasMenu = () => s.r.nodes(n => n.props.accessibilityRole === 'header' && text(n) === 'Gerenciar compra').length;
  await s.r.flush();
  assert.ok(hasMenu());
  s.press('Como você considera esta compra?Uma escolha sua, que pode ser revista.');
  await s.r.flush();
  s.press('Impulsiva');
  await s.r.flush();
  s.press('Salvar classificação');
  await s.r.flush();
  assert.equal(s.writes.length, 1);
  assert.deepEqual(s.callbacks, ['saved']);
  assert.ok(hasMenu());
  s.r.unmount();
});
test('voltar da classificação direta fecha sem gravar ou atualizar', async () => {
  const s = sheet({ action: 'CLASSIFICACAO' });
  await s.r.flush();
  s.press('Voltar', n => n.props.accessibilityRole === 'button');
  assert.equal(s.writes.length, 0);
  assert.deepEqual(s.callbacks, ['close']);
});
test('resposta perdida mantém formulário e recuperação fecha sem repetir o POST', async () => {
  const s = sheet({ action: 'CLASSIFICACAO', networkAfterWrite: true });
  await s.r.flush();
  s.press('Impulsiva');
  await s.r.flush();
  s.press('Salvar classificação');
  await s.r.flush();
  assert.deepEqual(s.callbacks, []);
  assert.ok(s.r.nodes(n => n.props.accessibilityRole === 'alert').length);
  s.press('Atualizar histórico');
  await s.r.flush();
  assert.equal(s.writes.length, 1);
  assert.deepEqual(s.callbacks, ['saved', 'close']);
});
test('reenviar classificação após resposta perdida preserva a operação e o evento único', async () => {
  const s = sheet({ action: 'CLASSIFICACAO', networkAfterWrite: true });
  await s.r.flush();
  s.press('Impulsiva');
  await s.r.flush();
  s.press('Salvar classificação');
  await s.r.flush();
  assert.deepEqual(s.callbacks, []);
  s.press('Salvar classificação');
  await s.r.flush();
  assert.equal(s.writes.length, 2);
  assert.deepEqual(s.writes[0], s.writes[1]);
  assert.equal(s.history.length, 1);
  assert.deepEqual(s.callbacks, ['saved', 'close']);
});
test('conflito permanece no formulário e a nova tentativa usa nova revisão e operação', async () => {
  const s = sheet({ action: 'CLASSIFICACAO', conflict: true });
  await s.r.flush();
  s.press('Impulsiva');
  await s.r.flush();
  s.press('Salvar classificação');
  await s.r.flush();
  assert.deepEqual(s.callbacks, []);
  s.press('Atualizar histórico');
  await s.r.flush();
  s.press('Salvar classificação');
  await s.r.flush();
  assert.deepEqual(s.writes.map(write => write.revisaoEsperada), [0, 1]);
  assert.notEqual(s.writes[0].operacaoId, s.writes[1].operacaoId);
  assert.deepEqual(s.callbacks, ['saved', 'close']);
});
test('historical comparison never falls back to current reference', () => {
  const r = createRenderer({
    'react-native': native,
    '../../api/client': { apiClient: {} },
    '../../api/tokenStorage': { tokenStorage: {} },
  });
  const { apresentarComparacao } = r.load(
    'src/components/PurchaseComponents/ComparacaoFinanceira.js',
  );
  const data = {
    compraCentavos: 80000,
    limiteAtualCentavos: 90000,
    limiteHistoricoCentavos: 65000,
  };
  assert.equal(apresentarComparacao(data).diferenca, -10000);
  assert.equal(apresentarComparacao(data, true).diferenca, 15000);
  assert.equal(
    apresentarComparacao({ ...data, limiteHistoricoCentavos: null }, true),
    null,
  );
});

test('reflections require informed evidence and do not turn refusals into a conclusion', async () => {
  const { reflexaoContextual } = await import(
    '../src/components/PurchaseComponents/reflexoesVisuais.js'
  );
  assert.equal(reflexaoContextual(null), null);
  assert.equal(
    reflexaoContextual({
      respostas: { planejamento: 'PREFIRO_NAO_RESPONDER' },
      itens: [{ planejamento: 'PREFIRO_NAO_RESPONDER' }],
    }),
    null,
  );
  const r = reflexaoContextual({
    respostas: { planejamento: 'PARCIALMENTE' },
    itens: [{ planejamento: 'NAO' }],
  });
  assert.equal(r.base.length, 2);
  assert.match(r.pergunta, /itens/);
  assert.equal('classificacao' in r, false);
});
test('summary batches keep session and reject foreign or duplicated purchase identities', async () => {
  const { storage, c } = session();
  let mode = 'valid';
  const calls = [];
  const r = createRenderer({
    '../api/tokenStorage': { tokenStorage: storage },
    '../api/client': {
      apiClient: {
        get: async (url, config) => {
          calls.push(config);
          const ids = config.params.ids.split(',').map(Number);
          return {
            data: {
              versaoContrato: 1,
              resumos:
                mode === 'missing'
                  ? []
                  : mode === 'foreign'
                  ? [{ compraId: 999, classificacao: 'PENDENTE' }]
                  : mode === 'duplicate'
                    ? [
                        { compraId: ids[0], classificacao: 'PENDENTE' },
                        { compraId: ids[0], classificacao: 'PENDENTE' },
                      ]
                    : ids.map((compraId) => ({
                        compraId,
                        oculto: mode === 'visibility-missing' ? undefined : false,
                        classificacao: compraId === 1 ? 'IMPULSIVA' : 'PENDENTE',
                      })),
            },
          };
        },
      },
    },
  });
  const { consultarResumosCompras } = r.load('src/services/resumosCompras.js');
  const result = await consultarResumosCompras(
    Array.from({ length: 101 }, (_, i) => ({ compra_id: i + 1 })),
  );
  assert.equal(calls.length, 2);
  assert.equal(result[1].classificacao, 'IMPULSIVA');
  assert.equal(calls[0].usageMonitoringSessionId, 1);
  mode = 'visibility-missing';
  await assert.rejects(consultarResumosCompras([{ compra_id: 1 }]));
  mode = 'foreign';
  await assert.rejects(consultarResumosCompras([{ compra_id: 1 }]));
  mode = 'duplicate';
  await assert.rejects(consultarResumosCompras([{ compra_id: 1 }]));
  mode = 'missing';
  await assert.rejects(consultarResumosCompras([{ compra_id: 1 }]));
  c.abort();
  await assert.rejects(consultarResumosCompras([{ compra_id: 1 }]));
});
