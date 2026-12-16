export { AuthService } from './auth.service';
export { StorageService, TOKEN_KEY, USER_KEY } from './storage.service';
export { DownloadService } from './download.service';
export { AttendanceService } from './attendance.service';
export type { DownloadItem } from './download.service';
export { XPService, XP_REWARDS, XP_LEVELS, XP_BADGES } from './xp.service';
export type { XPState, LevelInfo, Badge, XPDerivedStats } from './xp.service';
export { SupportService, formatSupportNumber } from './support.service';
export type { SupportContact } from './support.service';
export {
  speakCodo,
  toggleCodoVoice,
  stopCodoVoice,
  onCodoVoiceStop,
  isSpeaking,
  isVoiceAvailable,
  plainForSpeech,
  seedVoiceCache,
  seedHelpCache,
  getHelpCache,
  loadCodoScripts,
  codoScriptText,
  speakCodoSolution,
} from './codoVoice.service';
