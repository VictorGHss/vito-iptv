/**
 * Contrato de navegação por controle remoto (D-pad / teclado / Back).
 */

export type RemoteAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'select'
  | 'back'
  | 'playPause'
  | 'channelUp'
  | 'channelDown';

export interface NavigationPort {
  /** Move o foco espacial explicitamente para uma chave registrada. */
  focusKey(focusKey: string): void;
  /** Registra um manipulador na pilha do botão Back (retorna true se consumido). */
  pushBackHandler(handler: () => boolean): () => void;
  /** Escuta ações normalizadas de controle remoto/teclado. */
  onRemoteAction(listener: (action: RemoteAction) => void): () => void;
}
