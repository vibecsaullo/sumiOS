"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

const PRIVACY_STORAGE_KEY = "@sumios:hide-values";
export const MASKED_CURRENCY = "R$ •••••";

interface PrivacyContextValue {
  hideValues: boolean;
  setHideValues: (next: boolean) => void;
  toggleHideValues: () => void;
  maskCurrency: (formatted: string) => string;
}

const PrivacyContext = createContext<PrivacyContextValue>({
  hideValues: false,
  setHideValues: () => {},
  toggleHideValues: () => {},
  maskCurrency: (v) => v,
});

export function usePrivacy() {
  return useContext(PrivacyContext);
}

export const PrivacyProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [hideValues, setHideValuesState] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(PRIVACY_STORAGE_KEY);
      if (saved === "true") {
        setHideValuesState(true);
      }
    } catch {}
  }, []);

  const setHideValues = useCallback((next: boolean) => {
    setHideValuesState(next);
    try {
      window.localStorage.setItem(PRIVACY_STORAGE_KEY, String(next));
    } catch {}
  }, []);

  const toggleHideValues = useCallback(() => {
    setHideValuesState((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(PRIVACY_STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  }, []);

  const maskCurrency = useCallback(
    (formatted: string) => (hideValues ? MASKED_CURRENCY : formatted),
    [hideValues]
  );

  return (
    <PrivacyContext.Provider
      value={{ hideValues, setHideValues, toggleHideValues, maskCurrency }}
    >
      {children}
    </PrivacyContext.Provider>
  );
};
