import { createContext, useContext, useEffect } from 'react';

type TabChrome = {
  setTabBarHidden: (hidden: boolean) => void;
  /** Ride screen registers what to do when Ride is tapped while already on Ride. */
  setRideReselectHandler: (handler: (() => void) | null) => void;
};

export const TabChromeContext = createContext<TabChrome>({
  setTabBarHidden: () => {},
  setRideReselectHandler: () => {},
});

/** Hides the bottom tab bar while `hidden` is true (e.g. full-screen Pocket Mode). */
export function useHideTabBar(hidden: boolean) {
  const { setTabBarHidden } = useContext(TabChromeContext);
  useEffect(() => {
    setTabBarHidden(hidden);
    return () => setTabBarHidden(false);
  }, [hidden, setTabBarHidden]);
}

/** Runs `handler` when the Ride tab is tapped while Ride is already showing. */
export function useRideReselect(handler: () => void) {
  const { setRideReselectHandler } = useContext(TabChromeContext);
  useEffect(() => {
    setRideReselectHandler(handler);
    return () => setRideReselectHandler(null);
  }, [handler, setRideReselectHandler]);
}
