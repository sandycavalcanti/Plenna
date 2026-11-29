import React, { useEffect, useMemo, useState } from 'react';
import { tokenStorage } from '../../api/tokenStorage';
import { useUsageMonitoringPeriod } from '../../hooks/useUsageMonitoringPeriod';
import { useUsageMonitoringActivation } from '../../hooks/useUsageMonitoringActivation';
import { hasPreviouslyActivatedUsageMonitoring, synchronizeUsageMonitoring } from '../../services/usageMonitoringService';
import UsageTimeCard from './UsageTimeCard';
import { usageTodayData, usageUpdateLabel, usageCardMetrics, usageCardState } from '../../utils/usageMonitoringView';
import { obterJanelaDiaLocal } from '../../utils/tempoUsoSync';
export default function UsageTimePanel({
  month,
  compact = false,
  onSettings,
  onDetails
}) {
  const today = obterJanelaDiaLocal().dataLocal;
  const period = useUsageMonitoringPeriod(compact ? today.slice(0, 7) : month);
  const data = useMemo(() => compact ? usageTodayData(period.data, today) : period.data, [compact, period.data, today]);
  const metrics = useMemo(() => usageCardMetrics(data, today), [data, today]);
  const state = usageCardState({ ...period, today }, data, metrics, compact);
  const activation = useUsageMonitoringActivation({ onSettings, onActivated: period.refresh });
  const [previouslyActivated, setPreviouslyActivated] = useState(null);
  useEffect(() => {
    setPreviouslyActivated(null);
    if (state.action !== 'RESUME') return;
    let live = true;
    let session;
    const clear = () => { if (live) setPreviouslyActivated(null); };
    (async () => {
      session = await tokenStorage.captureSession();
      if (!live || !session || session.signal.aborted) return;
      session.signal.addEventListener('abort', clear);
      const previous = await hasPreviouslyActivatedUsageMonitoring(session);
      if (live && !session.signal.aborted) setPreviouslyActivated(previous);
    })().catch(clear);
    return () => {
      live = false;
      session?.signal.removeEventListener('abort', clear);
    };
  }, [state.action]);
  const activationLabel = previouslyActivated === true ? 'Retomar monitoramento' :
    previouslyActivated === false ? 'Concluir ativação' : 'Ativar monitoramento';
  async function retry() {
    if (state.action === 'SYNC') {
      try {
        await synchronizeUsageMonitoring();
      } catch {/* O estado da sessão já informa a falha. */}
    }
    period.refresh();
  }
  const total = metrics.total === 0 && state.kind !== 'DATA' ? null : metrics.total;
  return <UsageTimeCard compact={compact} scope={compact ? today : month} total={total} apps={metrics.apps} updated={usageUpdateLabel(data, compact)} state={state} onRetry={retry} onSettings={onSettings} onDetails={onDetails}
    onResume={() => activation.confirm(activationLabel, previouslyActivated === true ? 'Retomar' : 'Ativar')} activationLabel={activationLabel} resumeBusy={activation.busy} resumeMessage={activation.message} />;
}
