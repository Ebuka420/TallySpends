
import React, { useState } from "react";
import { Image, View } from "react-native";
import { bankLogo, resolveBank, type BankIdentity } from "../src/data/banks";
import logoBounds from "../src/data/bank-logo-bounds.json";

export default function BankLogo({ bank, size, onCard = false }: { bank: BankIdentity; size: number; color: string; fallbackSize?: number; onCard?: boolean }) {
  const source = bankLogo(bank);
  const [failedSource, setFailedSource] = useState<typeof source>();
  if (!source || source === failedSource) return null;
  const slug = resolveBank(bank)?.slug;
  const seamless = onCard && ["zenith-bank", "paycom", "paycom-(opay)", "guaranty-trust-bank"].includes(slug || "");
  // Ignore empty transparent canvas around wordmarks without modifying the artwork.
  const bounds = (logoBounds as Record<string, number[]>)[slug || ""];
  const inset = seamless ? 0 : size * .12;
  const scale = bounds ? (size - inset * 2) / Math.max(bounds[4], bounds[5]) : 1;
  return <View style={{ width: size, height: size, flexShrink: 0, borderRadius: seamless ? 0 : size * .2, overflow: "hidden", backgroundColor: seamless ? "transparent" : "#FFFFFF" }}><Image source={source} resizeMode="contain" accessible={false}
    onError={() => setFailedSource(source)}
    style={bounds ? { position: "absolute", width: bounds[0] * scale, height: bounds[1] * scale,
      left: (size - bounds[4] * scale) / 2 - bounds[2] * scale,
      top: (size - bounds[5] * scale) / 2 - bounds[3] * scale,
    } : { width: "100%", height: "100%" }} /></View>;
}
