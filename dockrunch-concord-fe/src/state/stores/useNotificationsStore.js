import { create } from 'zustand';
import { API } from '@/utils/API';

const MAX_NOTIFICATIONS = 60;

const wsBase = (url) => {
  try {
    const u = new URL(url || 'http://localhost:8000');
    return `${u.protocol === 'https:' ? 'wss' : 'ws'}://${u.host}`;
  } catch {
    return url?.replace('https://', 'wss://').replace('http://', 'ws://') || 'ws://localhost:8000';
  }
};

const initialState = {
  notifications: [],
  recipients: [],
  loading: false,
  wsStatus: 'off',
  ws: null,
  reconnectTimer: null,
  reconnectAttempt: 0,
};

export const useNotificationsStore = create((set, get) => ({
  ...initialState,

  clearState: () => {
    get().disconnect();
    set({
      notifications: [],
      recipients: [],
      loading: false,
      wsStatus: 'off',
    });
  },

  setRecipients: (recipients = []) => set({ recipients }),

  fetchNotifications: async () => {
    set({ loading: true });
    try {
      const response = await API.get('/notifications/');
      set({ notifications: (response.data?.notifications || []).slice(0, MAX_NOTIFICATIONS) });
      return { ok: true };
    } catch (error) {
      return { ok: false, error };
    } finally {
      set({ loading: false });
    }
  },

  fetchRecipients: async () => {
    try {
      const response = await API.get('/notifications/recipients/');
      set({ recipients: response.data?.recipients || [] });
      return { ok: true };
    } catch (error) {
      return { ok: false, error };
    }
  },

  upsertFromSocket: (notification) => {
    if (!notification?.id) return;
    set((state) => {
      if (state.notifications.some((n) => n.id === notification.id)) return state;
      return {
        notifications: [notification, ...state.notifications].slice(0, MAX_NOTIFICATIONS),
      };
    });
  },

  markReadLocal: (notificationId) => {
    if (!notificationId) return;
    set((state) => ({
      notifications: state.notifications.map((n) =>
        n.id === notificationId ? { ...n, is_read: true } : n
      ),
    }));
  },

  markAllReadLocal: (notificationIds = []) => {
    if (!notificationIds.length) return;
    set((state) => ({
      notifications: state.notifications.map((n) =>
        notificationIds.includes(n.id) ? { ...n, is_read: true } : n
      ),
    }));
  },

  deleteLocal: (notificationId) => {
    if (!notificationId) return;
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== notificationId),
    }));
  },

  connect: ({ token, apiUrl }) => {
    if (!token) return;

    const currentWs = get().ws;
    if (currentWs && (currentWs.readyState === WebSocket.OPEN || currentWs.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const connectSocket = () => {
      const { reconnectAttempt } = get();
      const socket = new WebSocket(`${wsBase(apiUrl)}/ws/notifications/?token=${encodeURIComponent(token)}`);

      set({ ws: socket });

      socket.onopen = () => {
        set({ wsStatus: 'on', reconnectAttempt: 0 });
      };

      socket.onclose = () => {
        set({ wsStatus: 'off', ws: null });
        const delay = Math.min(1000 * 2 ** reconnectAttempt, 30000);
        const timer = setTimeout(() => {
          set((state) => ({ reconnectTimer: null, reconnectAttempt: state.reconnectAttempt + 1 }));
          connectSocket();
        }, delay);
        set({ reconnectTimer: timer });
      };

      socket.onerror = () => {
        set({ wsStatus: 'err' });
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload?.type === 'notification' && payload.notification) {
            get().upsertFromSocket(payload.notification);
          }
        } catch {
          // no-op
        }
      };
    };

    connectSocket();
  },

  disconnect: () => {
    const { ws, reconnectTimer } = get();
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
    }
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
    set({ ws: null, reconnectTimer: null, reconnectAttempt: 0, wsStatus: 'off' });
  },
}));
