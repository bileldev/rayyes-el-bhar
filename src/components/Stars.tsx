import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './ui';
import { colors } from '@/lib/theme';

export function Stars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n}/5`} onPress={() => onChange(n)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 28, lineHeight: 40, color: n <= value ? colors.sun : colors.border }}>★</Text>
        </Pressable>
      ))}
    </View>
  );
}
