import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { apiClient } from '../../api/client';
import { tokenStorage } from '../../api/tokenStorage';
import { consultarAvaliacaoComExplicacao, validarAvaliacao, validarExplicacaoAvaliacao } from '../../services/avaliacaoCompraService';
import RegistroAvaliacao from './RegistrosContextuais/RegistroAvaliacao';
import { trechosHistoricos } from './RegistrosContextuais/apresentacao';
import { styles } from './RegistrosContextuais/RegistroHistorico.styles';
export default function HistoricoAvaliacoes({
  compraId,
  revisao,
  modo = 'avaliacoes'
}) {
  const [cursor, setCursor] = useState(undefined);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(null);
  const [state, setState] = useState({
    loading: true,
    rows: []
  });
  useEffect(() => {
    setCursor(undefined);
    setSelected(null);
  }, [compraId, revisao]);
  useEffect(() => {
    let active = true,
      session,
      clear;
    setSelected(null);
    setState({
      loading: true,
      rows: [],
      compraId,
      revisao,
      cursor
    });
    (async () => {
      try {
        session = await tokenStorage.captureSession();
        if (!active) return;
        if (!session) throw Error('SESSION_REQUIRED');
        clear = () => {
          active = false;
          setSelected(null);
          setState({
            rows: [],
            session: true,
            compraId,
            revisao,
            cursor
          });
        };
        session.signal.addEventListener('abort', clear, {
          once: true
        });
        tokenStorage.assertSession(session.id);
        const reflections = modo === 'reflexoes';
        const url = `/v2/compras/${compraId}/avaliacoes`;
        const options = { signal: session.signal, usageMonitoringSessionId: session.id };
        let before = cursor;
        while (active) {
          const {
            data
          } = await consultarAvaliacaoComExplicacao(apiClient, url + '/historico', {
            ...options,
            params: before === undefined ? {} : { antes: before }
          });
          tokenStorage.assertSession(session.id);
          if (data?.versaoContrato !== 1 || data.compraId !== compraId || !Array.isArray(data.avaliacoes) || data.avaliacoes.length > 20 || !data.avaliacoes.every((row, index, rows) => Number.isSafeInteger(row.avaliacaoId) && row.avaliacaoId > 0 && (before === undefined || row.avaliacaoId < before) && (index === 0 || row.avaliacaoId < rows[index - 1].avaliacaoId) && typeof row.criadaEm === 'string' && Number.isFinite(Date.parse(row.criadaEm)) && typeof row.versaoMotor === 'string' && Number.isSafeInteger(row.contextoRevisao) && row.contextoRevisao >= 0 && ['VIGENTE', 'DESATUALIZADA'].includes(row.atualidade)) || data.proximoAntes !== null && (data.avaliacoes.length !== 20 || data.proximoAntes !== data.avaliacoes[19].avaliacaoId)) throw Error('INVALID_HISTORY');
          data.avaliacoes.forEach(row => validarExplicacaoAvaliacao(row.explicacao));
          const rows = [];
          for (const row of data.avaliacoes) {
            if (!active) return;
            if (!reflections) {
              rows.push(row);
              continue;
            }
            if (row.explicacao) {
              if (row.explicacao.reflexao?.trim()) rows.push(row);
              continue;
            }
            const detail = validarAvaliacao(
              (await consultarAvaliacaoComExplicacao(apiClient, url + '/' + row.avaliacaoId, options)).data,
              compraId
            );
            tokenStorage.assertSession(session.id);
            if (detail.avaliacaoId !== row.avaliacaoId || Date.parse(detail.criadaEm) !== Date.parse(row.criadaEm) ||
              (detail.resultado && (detail.resultado.contextoRevisao !== row.contextoRevisao || detail.resultado.versaoMotor !== row.versaoMotor))) throw Error('INVALID_HISTORY');
            if (detail.resultado?.interpretacao.reflexao?.trim()) rows.push({ ...row, legacyResult: detail.resultado });
          }
          if (reflections && !rows.length && data.proximoAntes !== null) {
            before = data.proximoAntes;
            continue;
          }
          if (active) setState({
            rows,
            next: data.proximoAntes,
            compraId,
            revisao,
            cursor
          });
          break;
        }
      } catch {
        if (active) setState({
          rows: [],
          error: true,
          compraId,
          revisao,
          cursor
        });
      }
    })();
    return () => {
      active = false;
      if (clear) session?.signal.removeEventListener('abort', clear);
    };
  }, [compraId, revisao, cursor, retry, modo]);
  const current = state.compraId === compraId && state.revisao === revisao && state.cursor === cursor ? state : {
    loading: true,
    rows: []
  };
  const reflectionText = row => {
    const text = trechosHistoricos(row.explicacao?.reflexao ?? row.legacyResult?.interpretacao.reflexao);
    return (text.pergunta ?? text.original)?.trim();
  };
  const visibleReflections = new Set();
  if (modo === 'reflexoes' && selected !== null) {
    const openRow = current.rows.find(row => row.avaliacaoId === selected);
    if (openRow) visibleReflections.add(reflectionText(openRow));
  }
  const touch = {
    minHeight: 48,
    justifyContent: 'center',
    paddingVertical: 8
  };
  if (current.session) return <Text>Sua sessão mudou. Entre novamente.</Text>;
  return <View style={styles.list}>
    {current.loading && <ActivityIndicator accessibilityLabel="Carregando histórico de avaliações" />}
    {current.error && <><Text accessibilityRole="alert">Não foi possível consultar as avaliações.</Text>
      <Pressable accessibilityRole="button" style={touch} onPress={() => setRetry(value => value + 1)}><Text>Tentar novamente</Text></Pressable></>}
    {!current.loading && !current.error && current.rows.length === 0 && <Text>{modo === 'reflexoes' ? 'Nenhuma reflexão registrada.' : 'Nenhuma avaliação registrada.'}</Text>}
    {current.rows.map(row => {
      let hidePreview = false;
      if (modo === 'reflexoes') {
        const text = reflectionText(row);
        hidePreview = visibleReflections.has(text);
        visibleReflections.add(text);
      }
      return <RegistroAvaliacao key={row.avaliacaoId} row={row} compraId={compraId} modo={modo} hidePreview={hidePreview} expanded={selected === row.avaliacaoId} onToggle={() => setSelected(selected === row.avaliacaoId ? null : row.avaliacaoId)} />;
    })}
    {!!current.next && <Pressable accessibilityRole="button" style={touch} onPress={() => {
      setSelected(null);
      setCursor(current.next);
    }}><Text>{modo === 'reflexoes' ? 'Reflexões anteriores' : 'Avaliações anteriores'}</Text></Pressable>}
    {cursor !== undefined && <Pressable accessibilityRole="button" style={touch} onPress={() => {
      setSelected(null);
      setCursor(undefined);
    }}><Text>Voltar às mais recentes</Text></Pressable>}
  </View>;
}
