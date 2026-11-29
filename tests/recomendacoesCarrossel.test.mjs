import assert from 'node:assert/strict';
import test from 'node:test';
import { createRenderer } from './helpers/componentRenderer.mjs';

test('carrossel mantém vazio, cartão único e ordem com paginação acessível', async () => {
  const h = createRenderer();
  const Component = h.load('src/components/HomeComponents/RecomendacoesCarrossel.js').default;
  const items = [{ chave: 'primeira' }, { chave: 'segunda' }, { chave: 'terceira' }];
  const renderItem = item => item.chave;
  const pages = () => h.nodes(node => node.type === 'ScrollView');
  const buttons = () => h.nodes(node => node.type === 'Pressable');
  h.mount(Component, { itens: [], renderItem });
  await h.flush();
  assert.equal(pages().length, 0);
  h.update({ itens: items.slice(0, 1), renderItem });
  await h.flush();
  assert.equal(pages().length, 0);
  assert.equal(buttons().length, 0);
  h.update({ itens: items, renderItem });
  await h.flush();
  h.nodes(node => node.props.onLayout)[0].props.onLayout({ nativeEvent: { layout: { width: 320 } } });
  await h.flush();
  const [page] = pages();
  assert.equal(page.props.horizontal, true);
  assert.equal(page.props.pagingEnabled, true);
  assert.deepEqual(page.props.children.map(child => child.props.children[0]), items.map(item => item.chave));
  assert.deepEqual(buttons().map(button => button.props.accessibilityLabel), [
    'Recomendação 1 de 3', 'Recomendação 2 de 3', 'Recomendação 3 de 3',
  ]);
  page.props.onScroll({ nativeEvent: { contentOffset: { x: 320 } } });
  await h.flush();
  assert.deepEqual(buttons().map(button => button.props.accessibilityState.selected), [false, true, false]);
  h.unmount();
});
