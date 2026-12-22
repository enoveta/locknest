import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { AppIcon } from './AppIcon';
import type { InstalledApp } from '../services/installedAppsService';

type Props = {
  apps: InstalledApp[];
  /** Package names that are ticked. */
  selected: string[];
  onToggle: (app: InstalledApp, nextSelected: boolean) => void;
};

/** A tickable list of apps, used to choose what Stay and Guest Mode allow. */
export function AppChoiceList({ apps, selected, onToggle }: Props) {
  return (
    <View style={styles.list}>
      {apps.map(app => {
        const isSelected = selected.includes(app.packageName);
        return (
          <Pressable
            key={app.packageName}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isSelected }}
            onPress={() => onToggle(app, !isSelected)}
            style={({ pressed }) => [
              styles.row,
              isSelected ? styles.rowSelected : null,
              pressed ? styles.pressed : null,
            ]}>
            <AppIcon packageName={app.packageName} appName={app.appName} size={30} style={styles.icon} />
            <Text style={styles.name}>{app.appName}</Text>
            <View style={[styles.check, isSelected ? styles.checkOn : null]}>
              {isSelected ? <Text style={styles.checkMark}>✓</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panel,
  },
  rowSelected: {
    borderColor: 'rgba(77,163,255,0.55)',
    backgroundColor: 'rgba(77,163,255,0.10)',
  },
  pressed: {
    opacity: 0.8,
  },
  icon: {
    marginRight: 12,
  },
  name: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkMark: {
    color: '#04101d',
    fontSize: 14,
    fontWeight: '900',
  },
});
