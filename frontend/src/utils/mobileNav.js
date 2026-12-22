/** Pages with their own action at the bottom of the screen, where two bars would stack up. */
export const hidesTabBar = (pathname) => /^\/(product\/|checkout)/.test(pathname);
