import { Mic2, ScanLine, Users, VolumeX } from "lucide-react";
import type { DashboardData, VoiceMember } from "../types";
import { useI18n } from "../i18n";

interface VoicePresenceBarProps {
  members: VoiceMember[];
  live: DashboardData | null;
}

export function VoicePresenceBar({ members, live }: VoicePresenceBarProps) {
  const { t } = useI18n();
  return (
    <section className="voice-presence-bar" aria-label={t("Discord 語音頻道成員")}>
      <div className="presence-summary">
        <Users size={16} />
        <span>
          <b>{members.length}</b> {t("位成員")}
        </span>
      </div>
      <div className="presence-members">
        {members.map((member) => {
          const transcribing = live?.transcribing_user_id === member.id;
          return (
            <article
              key={member.id}
              className={`${member.speaking ? "speaking" : ""} ${transcribing ? "transcribing" : ""}`}
              title={`@${member.username}`}
            >
              <span className="presence-avatar">
                {member.avatar_url ? (
                  <img src={member.avatar_url} alt="" />
                ) : (
                  member.display_name.slice(0, 1).toUpperCase()
                )}
                <i />
              </span>
              <span>
                <strong>{member.display_name}</strong>
                <small>
                  {transcribing ? (
                    <>
                      <ScanLine size={10} /> {t("轉錄中")}
                    </>
                  ) : member.speaking ? (
                    <>
                      <Mic2 size={10} /> {t("講緊嘢")}
                    </>
                  ) : member.muted ? (
                    <>
                      <VolumeX size={10} /> {t("已靜音")}
                    </>
                  ) : null}
                </small>
              </span>
            </article>
          );
        })}
      </div>
    </section>
  );
}
