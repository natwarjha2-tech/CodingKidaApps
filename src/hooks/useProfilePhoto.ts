/**
 * Profile photo: add, replace and remove. Shared by the Profile tab and the
 * Edit Profile screen so both behave the same (logic moved here unchanged from
 * the Profile tab).
 *  - No photo → tap opens the picker.
 *  - Photo set → tap offers "Replace Photo" or "Remove Photo".
 */
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useAuthStore } from '@/store';
import { StorageService, USER_KEY } from '@/services/storage.service';
import { apiClient, studentApi } from '@/api';

export function useProfilePhoto() {
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const [avatarUri, setAvatarUri] = useState<string | null>(user?.avatarUrl ?? null);
  const [uploading, setUploading] = useState(false);

  // Sync avatarUri whenever user.avatarUrl changes (e.g. after app init fetches fresh presigned URL)
  useEffect(() => {
    if (user?.avatarUrl) {
      setAvatarUri(user.avatarUrl);
    }
  }, [user?.avatarUrl]);

  const pickAvatar = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Please allow photo access to change your avatar.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]) {
      const uri = result.assets[0].uri;
      setAvatarUri(uri); // show locally immediately
      setUploading(true);
      try {
        const formData = new FormData();
        formData.append('avatar', { uri, name: 'avatar.jpg', type: 'image/jpeg' } as any);
        const res = await apiClient.post<{ success: boolean; avatarUrl: string }>(
          '/api/student/avatar',
          formData,
          { headers: { 'Content-Type': 'multipart/form-data' } }
        );
        if (res.data?.success) {
          // Fetch fresh presigned URL via GET — raw S3 URL from POST is private
          const avatarRes = await studentApi.getAvatar();
          const freshUrl = avatarRes?.avatarUrl ?? null;
          if (freshUrl) {
            setAvatarUri(freshUrl);
            updateUser({ avatarUrl: freshUrl });
            // Save fresh presigned URL in SecureStore for this session
            const updatedUser = { ...user, avatarUrl: freshUrl };
            await StorageService.setObject(USER_KEY, updatedUser);
          }
        }
      } catch {
        Alert.alert('Upload Failed', 'Could not upload avatar. Please try again.');
        setAvatarUri(user?.avatarUrl ?? null); // revert on failure
      } finally {
        setUploading(false);
      }
    }
  };

  const deleteAvatar = async () => {
    Alert.alert(
      'Remove Photo',
      'Are you sure you want to remove your profile photo?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove', style: 'destructive', onPress: async () => {
            setUploading(true);
            try {
              await apiClient.delete('/api/student/avatar');
              setAvatarUri(null);
              updateUser({ avatarUrl: undefined });
              const updatedUser = { ...user, avatarUrl: null };
              await StorageService.setObject(USER_KEY, updatedUser);
            } catch {
              Alert.alert('Error', 'Could not remove photo. Please try again.');
            } finally {
              setUploading(false);
            }
          },
        },
      ]
    );
  };

  const handleAvatarPress = () => {
    if (uploading) return;
    if (avatarUri) {
      // Has a photo — offer Replace or Remove
      Alert.alert('Profile Photo', 'What would you like to do?', [
        { text: 'Cancel', style: 'cancel' },
        { text: '📷 Replace Photo', onPress: pickAvatar },
        { text: '🗑 Remove Photo', style: 'destructive', onPress: deleteAvatar },
      ]);
    } else {
      // No photo — go straight to picker
      pickAvatar();
    }
  };

  return { avatarUri, uploading, handleAvatarPress };
}
