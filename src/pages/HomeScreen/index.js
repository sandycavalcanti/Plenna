import { obterJanelaDiaLocal } from '../../utils/tempoUsoSync';
import { usageMonitoringReadsEnabled } from '../../api/usageMonitoringPolicy';
import UsageTimePanel from '../../components/UsageTimePanel';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Animated, View, Text, TouchableOpacity, ScrollView, RefreshControl } from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { styles } from './styles';
import { createChatSessionId } from '../ChatScreen/chatState';
import CardFinanceiroHome from '../../components/HomeComponents/CardFinanceiroHome';
import MetasHome from '../../components/HomeComponents/MetasHome';
import { useMetasHome } from '../../hooks/useMetasHome';
import { destaquesHome, unificarDestaquesHome } from '../../utils/destaquesHome';
import { estaRecomendacaoExpirada } from '../../utils/recomendacaoExpiracao';
import { resumirTempoHoje, formatarTempoUso } from '../../utils/resumoTempoUso';
import SeletorMensalHome from '../../components/HomeComponents/SeletorMensalHome';
import SeletorMes from '../../components/SeletorMes';
import { useResumoHome } from '../../hooks/useResumoHome';
import { useTempoUsoHome } from '../../hooks/useTempoUsoHome';
import { periodoMensalSaoPaulo } from '../../utils/resumoFinanceiro';
import PurchaseHero from '../../components/PurchaseHero';
import { COLORS } from '../../constants/colors';
import { useDataRefresh } from '../../hooks/useDataRefresh';
import { getUnreadCount, waitForPendingNotificationReads } from '../../services/notifications/notificationApi';
import { getUnreadBadgeLabel } from '../../services/notifications/notificationPresentation';
import { useRecomendacoesHome } from '../../hooks/useRecomendacoesHome';
import { obterContextoRecomendacao } from '../../api/recomendacoes';
import { useDescobertasResumo } from '../../hooks/useDescobertasResumo';
import { cartoesResumo } from '../../utils/selecionarDescobertas';
import AppEmptyState from '../../components/Common/AppEmptyState';
import RecomendacoesCarrossel from '../../components/HomeComponents/RecomendacoesCarrossel';

export default function HomeScreen({ navigation }) {
  const tabBarHeight = useBottomTabBarHeight();
  const { fetchUsuario } = useDataRefresh();
  const [periodo, setPeriodo] = useState(() => periodoMensalSaoPaulo());
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const financeiro = useResumoHome(periodo);
  const descobertas = useDescobertasResumo(periodo);
  const tempo = useTempoUsoHome(!usageMonitoringReadsEnabled);
  const metas = useMetasHome(periodo);
  const recomendacoes = useRecomendacoesHome(periodo);
  const [usuario, setUsuario] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const isFocused = useIsFocused();
  const bellRotation = useRef(new Animated.Value(0)).current;
  const bellAnimationRef = useRef(null);

  const openUsageDetails = () => navigation.navigate('Dashboard', {
    indicador: 'tempo',
    periodo: obterJanelaDiaLocal().dataLocal.slice(0, 7),
    focoTempo: Date.now()
  });
  const refetchAllData = useCallback(async () => {
    setRefreshing(true);
    try {
      setUsuario(await fetchUsuario());
    } finally {
      setRefreshing(false);
    }
  }, [fetchUsuario]);

  const refetchUnreadCount = useCallback(async () => {
    try {
      await waitForPendingNotificationReads();
      setUnreadCount(await getUnreadCount());
    } catch {
      // O sino continua funcional mesmo quando a consulta do contador falha.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refetchAllData();
      refetchUnreadCount();
    }, [refetchAllData, refetchUnreadCount]),
  );

  useEffect(() => {
    const shouldAnimate = isFocused && unreadCount > 0;
    if (!shouldAnimate) {
      bellAnimationRef.current?.stop();
      bellAnimationRef.current = null;
      bellRotation.stopAnimation();
      bellRotation.setValue(0);
      return undefined;
    }
    const shake = Animated.sequence([
      Animated.timing(bellRotation, { toValue: -20, duration: 90, useNativeDriver: true }),
      Animated.timing(bellRotation, { toValue: 20, duration: 140, useNativeDriver: true }),
      Animated.timing(bellRotation, { toValue: -10, duration: 100, useNativeDriver: true }),
      Animated.timing(bellRotation, { toValue: 10, duration: 100, useNativeDriver: true }),
      Animated.timing(bellRotation, { toValue: 0, duration: 90, useNativeDriver: true }),
      Animated.delay(3000),
    ]);
    const loop = Animated.loop(shake, { resetBeforeIteration: false });
    bellAnimationRef.current = loop;
    loop.start();
    return () => {
      loop.stop();
      if (bellAnimationRef.current === loop) bellAnimationRef.current = null;
      bellRotation.stopAnimation();
      bellRotation.setValue(0);
    };
  }, [bellRotation, isFocused, unreadCount]);

  const openNotifications = useCallback(() => {
    const parentNavigation = navigation.getParent?.();
    (parentNavigation || navigation).navigate('Notifications');
  }, [navigation]);
  const unreadBadgeLabel = getUnreadBadgeLabel(unreadCount);
  const destaques = destaquesHome(
    financeiro.loading || financeiro.error ? null : financeiro.dados,
    metas.loading || metas.error ? [] : metas.metas,
    unreadCount,
  );
  const itensParaVoce = unificarDestaquesHome(
    recomendacoes.itens,
    destaques,
    recomendacoes.consentimentoAtivo === true,
    cartoesResumo(descobertas.dados),
  );
  const descobertasEmCarregamento = descobertas.loading && !descobertas.dados;
  const tempoTemDados = tempo.estado === 'DISPONIVEL' && resumirTempoHoje(tempo.registros) > 0;
  const atualizarParaVoce = useCallback(() => {
    recomendacoes.refresh();
    descobertas.refresh();
  }, [descobertas.refresh, recomendacoes.refresh]);
  const conversarSobreRecomendacao = useCallback(async (item) => {
    try {
      await recomendacoes.updateStatus(item.id, 'VISUALIZADA');
    } catch {
      // O texto do card continua disponível mesmo se a atualização falhar.
    }
    let contexto = `Quero conversar sobre a recomendação "${item.titulo}". ${item.texto}`;
    try {
      const resposta = await obterContextoRecomendacao(item.id);
      if (typeof resposta?.contexto === 'string' && resposta.contexto.trim()) contexto = resposta.contexto;
    } catch {
      // O texto do card permanece disponível.
    }
    navigation.navigate('Chat', { mode: 'new', chatSessionId: createChatSessionId(), recommendationContext: contexto.slice(0, 800) });
  }, [navigation, recomendacoes]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, marginTop: 10, paddingBottom: tabBarHeight + 32 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              financeiro.refresh();
              descobertas.refresh();
              recomendacoes.refresh();
              metas.refresh();
              tempo.refresh();
              refetchAllData();
            }}
            tintColor={COLORS.dadoUm}
          />
        }
      >
        <View style={styles.topBar}>
          <View style={styles.topBarTextBlock}>
            <Text style={styles.greeting}>Olá, {usuario?.usuario_nome}!</Text>
            <Text style={styles.subtitle}>Vamos ter um mês mais consciente?</Text>
          </View>
          <TouchableOpacity style={[styles.notificationButton, unreadCount > 0 ? styles.notificationButtonPending : null]} onPress={openNotifications} activeOpacity={0.8}>
            <Animated.View style={{ transform: [{ rotate: bellRotation.interpolate({ inputRange: [-10, 10], outputRange: ['-10deg', '10deg'] }) }] }}>
              <MaterialCommunityIcons name="bell-outline" size={26} color={COLORS.dashboardMetaValor} />
            </Animated.View>
            {unreadBadgeLabel ? <View style={styles.notificationBadge}><Text style={styles.notificationBadgeText}>{unreadBadgeLabel}</Text></View> : null}
          </TouchableOpacity>
        </View>

        <SeletorMensalHome
          periodo={periodo}
          limites={financeiro.dados?.seletor}
          loading={financeiro.loading}
          error={financeiro.error}
          onChange={setPeriodo}
          onChoose={financeiro.dados?.seletor ? () => setMonthPickerOpen(true) : undefined}
        />
        {financeiro.dados?.seletor ? <SeletorMes
          visible={monthPickerOpen}
          value={periodo}
          minMonth={financeiro.dados.seletor.periodoMinimo}
          maxMonth={financeiro.dados.seletor.periodoMaximo}
          onChange={setPeriodo}
          onClose={() => setMonthPickerOpen(false)}
        /> : null}
        <PurchaseHero />
        <View style={{ marginHorizontal: 18, marginBottom: 14 }}><CardFinanceiroHome dados={financeiro.dados} loading={financeiro.loading} error={financeiro.error} onRetry={financeiro.refresh} orcamentoFixo={usuario?.usuario_meta_valor_mensal} /></View>
        <MetasHome
          {...metas}
          periodo={periodo}
          periodoAtual={periodoMensalSaoPaulo()}
          onRetry={metas.refresh}
          onCreate={() => navigation.navigate('EditProfile', { mode: 'metas' })}
          onOpen={(meta) => navigation.navigate('MetaDetails', { metaId: meta.id, meta })}
        />
        {usageMonitoringReadsEnabled ? (
          <UsageTimePanel compact month={periodo} onSettings={() => navigation.navigate('Profile')} onDetails={openUsageDetails} />
        ) : (
          <View style={styles.timeCard}>
            <View style={styles.homeSectionHeader}>
              <View style={styles.homeSectionIcon}>
                <MaterialCommunityIcons name="clock-outline" size={20} color={COLORS.metaProgressFill} />
              </View>
              <Text style={styles.homeSectionTitle}>Tempo em aplicativos · hoje</Text>
            </View>
            {tempo.estado === 'SEM_CONSENTIMENTO' ? <AppEmptyState icon="shield-off-outline" title="Monitoramento desativado." compact /> : null}
            {tempo.estado === 'ERRO' ? <AppEmptyState icon="clock-alert-outline" title="Tempo indisponível." compact /> : null}
            {tempo.estado === 'CARREGANDO' || tempo.estado === 'NAO_SOLICITADO' ? <AppEmptyState icon="clock-outline" title="Carregando registros..." compact /> : null}
            {tempo.estado !== 'SEM_CONSENTIMENTO' && tempo.estado !== 'ERRO' && tempo.estado !== 'CARREGANDO' && tempo.estado !== 'NAO_SOLICITADO' && resumirTempoHoje(tempo.registros) > 0 ? <Text style={styles.timeValue}>{formatarTempoUso(resumirTempoHoje(tempo.registros))}</Text> : null}
            {tempo.estado !== 'SEM_CONSENTIMENTO' && tempo.estado !== 'ERRO' && tempo.estado !== 'CARREGANDO' && tempo.estado !== 'NAO_SOLICITADO' && resumirTempoHoje(tempo.registros) === 0 ? <AppEmptyState icon="clock-outline" title="Nenhum tempo registrado hoje" description="Seus dados de uso aparecerão aqui quando estiverem disponíveis." compact circleIcon /> : null}
            {tempoTemDados ? <TouchableOpacity accessibilityRole="button" onPress={openUsageDetails} style={styles.timeLink}><Text style={styles.timeLinkText}>Entender meu tempo</Text></TouchableOpacity> : null}
          </View>
        )}

        <View style={styles.recommendationCard}>
          <View style={styles.homeSectionHeader}>
            <View style={styles.homeSectionIcon}>
              <MaterialCommunityIcons name="lightbulb-outline" size={20} color={COLORS.metaProgressFill} />
            </View>
            <Text style={styles.homeSectionTitle}>Para você</Text>
          </View>
          {recomendacoes.loading || descobertasEmCarregamento ? <Text style={styles.recommendationStateText}>Carregando recomendações...</Text> : null}
          {recomendacoes.error || descobertas.error ? <TouchableOpacity onPress={atualizarParaVoce} accessibilityRole="button" style={styles.recommendationRetry}><Text style={styles.inlineActionText}>Não foi possível carregar todas as informações. Tentar novamente</Text></TouchableOpacity> : null}
          {recomendacoes.consentimentoAtivo === false ? <Text style={styles.recommendationStateText}>Ative as recomendações personalizadas no Perfil para receber sugestões baseadas em evidências.</Text> : null}
          {itensParaVoce.length > 0 ? <View style={styles.recommendationList}>
            {itensParaVoce[0].tipoItem === 'RECOMENDACAO' ? <RecomendacoesCarrossel itens={itensParaVoce} renderItem={item => (
              <View key={item.chave} style={styles.recommendationItem}>
                <Text style={styles.recommendationItemTitle}>{item.titulo}</Text>
                <Text style={styles.recommendationItemText}>{item.texto}</Text>
                <View style={styles.recommendationActions}>
                  {!estaRecomendacaoExpirada(item.expiraEm) ? (
                    <TouchableOpacity accessibilityRole="button" onPress={() => conversarSobreRecomendacao(item)}><Text style={styles.inlineActionText}>Conversar sobre isso</Text></TouchableOpacity>
                  ) : null}
                  <TouchableOpacity accessibilityRole="button" onPress={() => recomendacoes.updateStatus(item.id, 'DESCARTADA')}><Text style={styles.recommendationSecondaryAction}>Dispensar</Text></TouchableOpacity>
                </View>
              </View>
            )} /> : itensParaVoce.map(item => (
              <TouchableOpacity
                key={item.chave}
                accessibilityRole="button"
                onPress={() => item.acao === 'notificacoes' ? openNotifications() : item.acao === 'metas' ? navigation.navigate('EditProfile', { mode: 'metas' }) : navigation.navigate('Dashboard', { indicador: 'comportamento', periodo })}
                style={styles.recommendationItem}
              >
                <Text style={styles.recommendationItemTitle}>{item.titulo}</Text>
                <Text style={styles.recommendationItemText}>{item.mensagem}</Text>
              </TouchableOpacity>
            ))}
          </View> : null}
          {!recomendacoes.loading && !descobertas.loading && !recomendacoes.error && !descobertas.error && recomendacoes.consentimentoAtivo === true && itensParaVoce.length === 0 ? (
            <AppEmptyState icon="lightbulb-outline" title="Nenhuma recomendação por enquanto" description="Novas sugestões aparecerão aqui conforme você utiliza o Plenna." compact circleIcon style={styles.recommendationEmptyState} />
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
