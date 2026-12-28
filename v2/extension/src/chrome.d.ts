/**
 * The few Chrome extension APIs this extension calls, declared by hand so the
 * build needs no @types/chrome package. Shapes follow the Chrome Extensions
 * reference (developer.chrome.com/docs/extensions/reference/api).
 */
declare namespace chrome {
  namespace runtime {
    interface MessageSender {
      tab?: { id?: number; url?: string };
      origin?: string;
      url?: string;
    }
    const id: string;
    function sendMessage<T = unknown>(message: unknown): Promise<T>;
    const onMessage: {
      addListener(
        cb: (message: unknown, sender: MessageSender, sendResponse: (response?: unknown) => void) => boolean | void,
      ): void;
    };
    const onStartup: { addListener(cb: () => void): void };
    const onInstalled: { addListener(cb: (details: { reason: string }) => void): void };
  }
  namespace storage {
    interface Area {
      get(key: string): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(key: string): Promise<void>;
    }
    const session: Area;
    const local: Area;
  }
  namespace tabs {
    interface Tab {
      id?: number;
      url?: string;
    }
    function sendMessage<T = unknown>(tabId: number, message: unknown): Promise<T>;
    function query(q: { active: boolean; currentWindow: boolean }): Promise<Tab[]>;
    function create(props: { url: string }): Promise<Tab>;
  }
  namespace contextMenus {
    function create(props: { id: string; title: string; contexts: string[] }): void;
    const onClicked: { addListener(listener: (info: { menuItemId: string | number; selectionText?: string }) => void): void };
  }
  namespace scripting {
    interface RegisteredContentScript {
      id: string;
      matches?: string[];
      js?: string[];
      runAt?: "document_start" | "document_end" | "document_idle";
      world?: "ISOLATED" | "MAIN";
      persistAcrossSessions?: boolean;
    }
    function executeScript(injection: { target: { tabId: number }; files: string[] }): Promise<unknown[]>;
    function registerContentScripts(scripts: RegisteredContentScript[]): Promise<void>;
    function unregisterContentScripts(filter?: { ids?: string[] }): Promise<void>;
    function getRegisteredContentScripts(filter?: { ids?: string[] }): Promise<RegisteredContentScript[]>;
  }
  namespace identity {
    function launchWebAuthFlow(details: { url: string; interactive: boolean }): Promise<string | undefined>;
  }
  namespace permissions {
    function request(p: { origins?: string[]; permissions?: string[] }): Promise<boolean>;
    function remove(p: { origins?: string[]; permissions?: string[] }): Promise<boolean>;
    function contains(p: { origins?: string[]; permissions?: string[] }): Promise<boolean>;
    const onAdded: { addListener(cb: () => void): void };
  }
  namespace alarms {
    interface Alarm {
      name: string;
      scheduledTime: number;
      periodInMinutes?: number;
    }
    function create(name: string, info: { periodInMinutes?: number; delayInMinutes?: number }): Promise<void>;
    function get(name: string): Promise<Alarm | undefined>;
    function clear(name: string): Promise<boolean>;
    const onAlarm: { addListener(cb: (alarm: { name: string }) => void): void };
  }
  /**
   * Present only once the person has granted the optional `notifications` permission, so every call checks for it
   * (`chrome.notifications?.`).
   */
  const notifications:
    | {
        create(
          id: string,
          options: {
            type: "basic";
            iconUrl: string;
            title: string;
            message: string;
            buttons?: { title: string }[];
            requireInteraction?: boolean;
          },
        ): Promise<string>;
        clear(id: string): Promise<boolean>;
        onClicked: { addListener(cb: (id: string) => void): void };
        onButtonClicked: { addListener(cb: (id: string, buttonIndex: number) => void): void };
      }
    | undefined;
  namespace action {
    function setBadgeText(details: { text: string }): Promise<void>;
    function setBadgeBackgroundColor(details: { color: string }): Promise<void>;
    function setBadgeTextColor(details: { color: string }): Promise<void>;
    function setTitle(details: { title: string }): Promise<void>;
  }
}
