import { useState, useEffect, useCallback } from 'react';

interface SyncStatus {
  isOnline: boolean;
  isSyncing: boolean;
  pendingItemsCount: number;
}

/**
 * A custom hook to manage offline-first data synchronization.
 * It queues data when the user loses connection and automatically
 * attempts to sync with the backend once the connection is restored.
 */
export function useOfflineSync<T>(
  syncEndpoint: (data: T[]) => Promise<void>,
  storageKey: string = 'offline-sync-queue'
) {
  const [status, setStatus] = useState<SyncStatus>({
    isOnline: typeof window !== 'undefined' ? navigator.onLine : true,
    isSyncing: false,
    pendingItemsCount: 0,
  });

  // Load pending items from local storage
  const getQueue = (): T[] => {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem(storageKey);
    return stored ? JSON.parse(stored) : [];
  };

  const updateQueueCount = useCallback(() => {
    setStatus((prev) => ({ ...prev, pendingItemsCount: getQueue().length }));
  }, [storageKey]);

  // Add an item to the queue to be synced later
  const addToQueue = useCallback(
    (item: T) => {
      const queue = getQueue();
      queue.push(item);
      localStorage.setItem(storageKey, JSON.stringify(queue));
      updateQueueCount();
      
      // If we are online, trigger a sync immediately
      if (status.isOnline) {
        syncQueue();
      }
    },
    [status.isOnline, storageKey, updateQueueCount]
  );

  // Attempt to sync all queued items
  const syncQueue = useCallback(async () => {
    const queue = getQueue();
    if (queue.length === 0 || !status.isOnline) return;

    setStatus((prev) => ({ ...prev, isSyncing: true }));

    try {
      await syncEndpoint(queue);
      // Clear queue on successful sync
      localStorage.removeItem(storageKey);
      updateQueueCount();
    } catch (error) {
      console.error('Sync failed, items remain in queue:', error);
    } finally {
      setStatus((prev) => ({ ...prev, isSyncing: false }));
    }
  }, [syncEndpoint, status.isOnline, storageKey, updateQueueCount]);

  // Listen for network status changes
  useEffect(() => {
    updateQueueCount();

    const handleOnline = () => {
      setStatus((prev) => ({ ...prev, isOnline: true }));
      syncQueue(); // Auto-sync when coming back online
    };

    const handleOffline = () => {
      setStatus((prev) => ({ ...prev, isOnline: false }));
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncQueue, updateQueueCount]);

  return { status, addToQueue, forceSync: syncQueue };
}
