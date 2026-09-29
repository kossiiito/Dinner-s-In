import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { getProfileAvatar, PROFILE_AVATARS, type ProfileAvatarId } from '@/features/family/avatarOptions';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

type Props = {
  avatarId?: string;
  profileId?: string;
  selected?: boolean;
  onPress?: () => void;
  size?: 'small' | 'large';
  accessibilityLabel?: string;
};

export function ProfileAvatar({ avatarId, profileId, selected, onPress, size = 'small', accessibilityLabel }: Props) {
  const { palette } = useAppTheme();
  const avatar = getProfileAvatar(avatarId, profileId);
  const dimension = size === 'large' ? 64 : 48;
  const borderWidth = selected ? 2 : 1;
  const imageDimension = dimension - borderWidth * 2;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'radio' : undefined}
      accessibilityLabel={accessibilityLabel ?? avatar.label}
      accessibilityState={{ selected }}
      style={[
        styles.avatar,
        {
          width: dimension,
          height: dimension,
          borderRadius: dimension / 2,
          borderColor: selected ? palette.primary : palette.border,
          backgroundColor: palette.cream,
          borderWidth,
          shadowColor: palette.primary,
          shadowOpacity: selected ? 0.38 : 0,
          shadowRadius: selected ? 8 : 0,
          shadowOffset: { width: 0, height: 0 },
          elevation: selected ? 5 : 0,
        },
      ]}
    >
      <Image
        source={avatar.image}
        accessibilityIgnoresInvertColors
        style={{
          width: imageDimension,
          height: imageDimension,
          borderRadius: imageDimension / 2,
        }}
      />
      {selected ? (
        <View style={[styles.check, { backgroundColor: palette.primary }]}>
          <Ionicons name="checkmark" size={size === 'large' ? 13 : 10} color={palette.primaryContrast} />
        </View>
      ) : null}
    </Pressable>
  );
}

export function AvatarPicker({
  value,
  onChange,
}: {
  value?: string;
  onChange: (avatarId: ProfileAvatarId) => void;
}) {
  const { palette } = useAppTheme();
  return (
    <View>
      <AppText variant="label" style={{ marginBottom: spacing.sm }}>
        Avatar
      </AppText>
      <View style={styles.picker}>
        {PROFILE_AVATARS.map(({ id: avatarId }) => (
          <ProfileAvatar
            key={avatarId}
            avatarId={avatarId}
            selected={value === avatarId}
            onPress={() => onChange(avatarId)}
            size="large"
            accessibilityLabel={`Choose avatar ${getProfileAvatar(avatarId).label}`}
          />
        ))}
      </View>
      <AppText variant="caption" style={{ color: palette.textMuted }}>
        The selected avatar is saved locally for this profile.
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  check: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  picker: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
