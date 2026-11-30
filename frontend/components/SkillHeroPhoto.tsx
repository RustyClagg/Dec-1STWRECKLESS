import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SKILL_PHOTOS } from '@/lib/rideBetterSkillPhotos';
import type { SkillCategoryId } from '@/lib/rideBetterSkills';
import { RACING_THEME } from '@/lib/appTheme';

type SkillHeroPhotoProps = {
  categoryId: SkillCategoryId;
  onOpenResource: (url: string) => void;
};

function SkillHeroPhoto({ categoryId, onOpenResource }: SkillHeroPhotoProps) {
  const photo = SKILL_PHOTOS[categoryId];
  const licenseUrl = photo.licenseUrl;

  return (
    <View>
      <Image
        source={photo.image}
        style={styles.image}
        resizeMode="contain"
        accessibilityLabel={photo.description}
      />
      <Pressable
        accessibilityRole="link"
        onPress={() => onOpenResource(photo.sourceUrl)}
        style={styles.attribution}
      >
        <Text style={styles.attributionText}>
          Photo: {photo.creator} — {photo.title}
        </Text>
      </Pressable>
      {licenseUrl ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => onOpenResource(licenseUrl)}
          style={styles.license}
        >
          <Text style={styles.licenseText}>
            {photo.licenseName} · shown uncropped
          </Text>
        </Pressable>
      ) : (
        <Text style={styles.licenseText}>Public domain · shown uncropped</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  image: {
    width: '100%',
    height: 230,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    backgroundColor: RACING_THEME.surface,
  },
  attribution: {
    alignSelf: 'flex-start',
    marginTop: 7,
  },
  attributionText: {
    color: RACING_THEME.textSecondary,
    fontSize: 11,
    textDecorationLine: 'underline',
  },
  license: {
    alignSelf: 'flex-start',
    marginTop: 3,
  },
  licenseText: {
    color: RACING_THEME.textMuted,
    fontSize: 10,
  },
});

export default SkillHeroPhoto;
