import { apiClient } from './client';

export const CHAT_MAX_MESSAGE_CHARS = 4000;

function logChatFailure(operation, historicoId, error) {
  if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof console?.warn === 'function') {
    console.warn('chat_request_failed', {
      operation,
      historicoId: historicoId == null ? undefined : String(historicoId),
      etapa: error?.response ? 'http_response' : 'transport_or_client',
      status: error?.response?.status,
      codigo: typeof error?.code === 'string' ? error.code.slice(0, 80) : undefined,
    });
  }
}

export async function listHistories() {
  try {
    const response = await apiClient.get('/historicos');
    return Array.isArray(response.data) ? response.data : [];
  } catch (error) {
    logChatFailure('list_histories', null, error);
    throw error;
  }
}

export async function deleteHistory(historicoId) {
  try {
    const response = await apiClient.delete(`/historicos/${encodeURIComponent(historicoId)}`);
    return response.data;
  } catch (error) {
    logChatFailure('delete_history', historicoId, error);
    throw error;
  }
}

export async function getHistory(historicoId) {
  try {
    const response = await apiClient.get(`/historicos/${encodeURIComponent(historicoId)}`);
    return response.data;
  } catch (error) {
    logChatFailure('get_history', historicoId, error);
    throw error;
  }
}

export async function sendMessage(historicoId, texto) {
  try {
    const response = await apiClient.post(
      `/historicos/${encodeURIComponent(historicoId)}/mensagens`,
      { texto },
    );
    return response.data;
  } catch (error) {
    logChatFailure('send_message', historicoId, error);
    throw error;
  }
}

export async function sendFirstMessage(texto) {
  try {
    const response = await apiClient.post('/historicos/mensagens', { texto });
    return response.data;
  } catch (error) {
    logChatFailure('send_first_message', null, error);
    throw error;
  }
}

export function getChatErrorMessage(error, fallback = 'Não foi possível concluir a operação.') {
  const status = error?.response?.status;

  if (error?.code === 'RF017_SESSION_INVALIDATED') return 'Sua sessão expirou. Entre novamente para continuar.';
  if (status === 401) return 'Sua sessão expirou. Entre novamente para continuar.';
  if (status === 404) return 'Esta conversa não está disponível.';
  if (status === 502 || status === 504) {
    return 'A IA não conseguiu responder agora. Sua mensagem pode ter sido salva; o histórico foi atualizado.';
  }
  if (status === 400) return 'Confira os dados enviados e tente novamente.';
  if (!error?.response) return 'Não foi possível conectar ao Plenna. Verifique sua internet.';

  return fallback;
}
