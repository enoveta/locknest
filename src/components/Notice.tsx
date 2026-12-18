import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

type Props = {
  tone?: 'info' | 'success' | 'error';
  children: React.ReactNode;
};

/** A short message box: info (blue), success (green) or error (red). */
export function Notice({ tone = 'info', children }: Props) {
  return (
    <View style={[styles.box, styles[tone]]}>
      <Text style={[styles.text, tone === 'error' ? styles.errorText : null]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  info: {
    backgroundColor: 'rgba(77,163,255,0.10)',
    borderColor: 'rgba(77,163,255,0.30)',
  },
  success: {
    backgroundColor: 'rgba(56,211,159,0.10)',
    borderColor: 'rgba(56,211,159,0.35)',
  },
  error: {
    backgroundColor: 'rgba(255,93,115,0.10)',
    borderColor: 'rgba(255,93,115,0.35)',
  },
  text: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
  },
  errorText: {
    color: '#ffd5db',
  },
});
