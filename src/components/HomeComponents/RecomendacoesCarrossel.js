import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { COLORS } from '../../constants/colors';

function Paginas({ itens, renderItem, largura }) {
  const scroll = useRef(null);
  const [pagina, setPagina] = useState(0);

  return <>
    <ScrollView
      ref={scroll}
      horizontal
      pagingEnabled
      directionalLockEnabled
      showsHorizontalScrollIndicator={false}
      onScroll={event => {
        const indice = Math.round(event.nativeEvent.contentOffset.x / largura);
        setPagina(Math.max(0, Math.min(itens.length - 1, indice)));
      }}
      scrollEventThrottle={32}
    >
      {itens.map(item => <View key={item.chave} style={{ width: largura }}>{renderItem(item)}</View>)}
    </ScrollView>
    <View style={styles.indicadores}>
      {itens.map((item, indice) => <Pressable
        key={item.chave}
        accessibilityRole="button"
        accessibilityLabel={`Recomendação ${indice + 1} de ${itens.length}`}
        accessibilityState={{ selected: pagina === indice }}
        onPress={() => scroll.current?.scrollTo({ x: indice * largura, animated: false })}
        style={styles.alvo}
      >
        <View style={[styles.ponto, pagina === indice && styles.pontoAtivo]} />
      </Pressable>)}
    </View>
  </>;
}

export default function RecomendacoesCarrossel({ itens, renderItem }) {
  const [largura, setLargura] = useState(0);
  if (!itens.length) return null;
  if (itens.length === 1) return renderItem(itens[0]);
  return <View onLayout={event => setLargura(event.nativeEvent.layout.width)}>
    {largura > 0 ? <Paginas
      key={JSON.stringify([largura, ...itens.map(item => item.chave)])}
      itens={itens}
      renderItem={renderItem}
      largura={largura}
    /> : renderItem(itens[0])}
  </View>;
}

const styles = StyleSheet.create({
  indicadores: { flexDirection: 'row', justifyContent: 'center' },
  alvo: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  ponto: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.border },
  pontoAtivo: { backgroundColor: COLORS.dadoTres },
});
