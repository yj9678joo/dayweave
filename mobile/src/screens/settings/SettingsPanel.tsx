import { Platform, Text, View } from "react-native";
import { backend } from "../../shared/backend";
import { alert, Btn, s } from "../../shared/ui";

type SettingsPanelProps = {
  owner: string;
  statusLine: string;
  pending: number;
  online: boolean;
  peerId: string | null;
  pairError: string;
  codeCount: number;
  onClose: () => void;
  onSync: () => void;
  onExit: (deleteAccount: boolean) => void;
  onOpenSharing: () => void;
  onOpenCodes: () => void;
  onAddCode: () => void;
};

export function SettingsPanel({
  owner,
  statusLine,
  pending,
  online,
  peerId,
  pairError,
  codeCount,
  onClose,
  onSync,
  onExit,
  onOpenSharing,
  onOpenCodes,
  onAddCode,
}: SettingsPanelProps) {
  return (
    <>
      <View style={s.rowBetween}>
        <Text style={s.title}>설정</Text>
        <Btn
          compact
          tone="outline"
          text="달력으로"
          onPress={onClose}
        />
      </View>

      {/* 계정 및 동기화 (SCR-03) */}
      <View style={[s.section, { padding: 14, gap: 10 }]}>
        <View style={s.rowBetween}>
          <Text style={s.sub}>계정 및 동기화</Text>
          <Text style={s.caption}>{statusLine}</Text>
        </View>
        {owner === "local" ? (
          <Text style={s.muted}>
            {Platform.OS === "web"
              ? "이 브라우저에 개인 기록을 저장하고 있어요. 계정 연결, 동기화, 기기 알림은 앱에서 지원해요."
              : "서버 계정을 연결하려면 앱의 Supabase 환경설정이 필요해요. 현재는 이 기기에 저장되는 로컬 모드입니다."}
          </Text>
        ) : (
          <View style={s.row}>
            <Btn compact tone="outline" text="지금 동기화" onPress={onSync} />
            <Btn
              compact
              tone="outline"
              text="로그아웃"
              onPress={() =>
                alert(
                  "로그아웃",
                  pending
                    ? "미전송 " +
                        pending +
                        "건이 있습니다. 동기화하거나 기기에서 폐기하세요."
                    : "이 기기의 개인 데이터를 지웁니다.",
                  [
                    { text: "취소" },
                    { text: "동기화", onPress: onSync },
                    {
                      text: "기기에서 지우고 로그아웃",
                      onPress: () => onExit(false),
                    },
                  ],
                )
              }
            />
            <Btn
              compact
              tone="danger"
              text="계정 삭제"
              onPress={() =>
                alert(
                  "계정과 데이터를 삭제할까요?",
                  "Apple 본인 확인 후 복원할 수 없습니다.",
                  [
                    { text: "취소" },
                    { text: "삭제", onPress: () => onExit(true) },
                  ],
                )
              }
            />
          </View>
        )}
      </View>

      {/* 공유 캘린더 · 초대 및 공동 약속 관리 (SCR-08) */}
      <View style={[s.section, { padding: 14, gap: 10 }]}>
        <View style={s.rowBetween}>
          <Text style={s.sub}>공유 캘린더 · 공동 약속</Text>
          <Text style={s.caption}>
            {!backend || owner === "local"
              ? "로컬 모드"
              : !online
                ? "오프라인"
                : peerId
                  ? "1:1 연결됨"
                  : "미연결"}
          </Text>
        </View>
        <Text style={s.muted}>
          {!backend || owner === "local"
            ? "계정을 연결하면 초대 코드로 상대방과 공유 캘린더 및 공동 약속을 함께 관리할 수 있어요."
            : peerId
              ? "연결된 상대와의 공유 상태 확인, 공동 약속 추가·수정 및 연결 해제를 관리해요."
              : "1:1 초대 코드를 만들거나 전달받은 코드를 입력해 상대방과 연결해요."}
        </Text>
        {!!pairError && (
          <View style={s.errorBox}>
            <Text style={s.errorText}>{pairError}</Text>
          </View>
        )}
        <View style={s.row}>
          <Btn
            compact
            chosen={!peerId && !!backend && owner !== "local"}
            tone={
              !peerId && !!backend && owner !== "local"
                ? "default"
                : "outline"
            }
            text={
              peerId
                ? "1:1 공유 및 공동 약속 관리"
                : "상대방 초대 · 연결 설정"
            }
            onPress={onOpenSharing}
          />
        </View>
      </View>

      {/* 근무 코드 사전 관리 */}
      <View style={[s.section, { padding: 14, gap: 10 }]}>
        <View style={s.rowBetween}>
          <Text style={s.sub}>근무 코드 사전</Text>
          <Text style={[s.caption, { fontVariant: ["tabular-nums"] }]}>
            등록 {codeCount}개
          </Text>
        </View>
        <Text style={s.muted}>
          자주 쓰는 근무 코드와 시간을 등록해 두면 근무표 첨부에서 바로
          매칭돼요.
        </Text>
        <View style={s.row}>
          <Btn
            compact
            tone="outline"
            text={`근무 코드 사전 (${codeCount})`}
            onPress={onOpenCodes}
          />
          <Btn
            compact
            tone="outline"
            text="+ 근무코드 추가"
            onPress={onAddCode}
          />
        </View>
      </View>
    </>
  );
}
