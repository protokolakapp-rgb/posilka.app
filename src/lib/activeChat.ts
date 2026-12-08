/** Otevřená konverzace – upozornění na zprávu z ní se neukáže (člověk ji právě čte). Bez závislostí (čte ho i notifications). */
let activeThread: string | null = null;
export const setActiveThread = (id: string | null) => { activeThread = id; };
export const isActiveChatUrl = (url: unknown) => !!activeThread && url === `/chat/${activeThread}`;
