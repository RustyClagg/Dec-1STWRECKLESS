import React, { createContext, useContext, type ReactNode } from 'react';

export const APP_CANVAS_WIDTH = 570;
export const APP_CANVAS_HEIGHT = 665;

interface AppCanvasDimensions {
  width: number;
  height: number;
}

const AppCanvasContext = createContext<AppCanvasDimensions>({
  width: APP_CANVAS_WIDTH,
  height: APP_CANVAS_HEIGHT,
});

export function AppCanvasProvider({ children }: { children: ReactNode }) {
  return (
    <AppCanvasContext.Provider
      value={{ width: APP_CANVAS_WIDTH, height: APP_CANVAS_HEIGHT }}
    >
      {children}
    </AppCanvasContext.Provider>
  );
}

export function useAppCanvasDimensions() {
  return useContext(AppCanvasContext);
}
