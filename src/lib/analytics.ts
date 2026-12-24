import { FunnelEvent } from "@/types/studio";

type Listener = (events: FunnelEvent[]) => void;

class FunnelAnalytics {
  private events: FunnelEvent[] = [];
  private listeners = new Set<Listener>();

  track(
    name: FunnelEvent["name"],
    payload: Record<string, string | number | boolean> = {}
  ) {
    const evt: FunnelEvent = {
      id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      timestamp: new Date().toISOString(),
      payload,
    };
    this.events = [evt, ...this.events].slice(0, 60);
    if (typeof window !== "undefined") {
      // Tomorrow: pipe cleanly to PostHog / GA4 / Meta Pixel
      console.info(`[pixelpup analytics] ${name}`, payload);
    }
    this.listeners.forEach((fn) => fn(this.events));
  }

  getEvents() {
    return this.events;
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
}

export const analytics = new FunnelAnalytics();
