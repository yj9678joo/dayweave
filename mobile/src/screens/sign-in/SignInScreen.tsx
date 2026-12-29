import * as Apple from "expo-apple-authentication";
import { Text, View } from "react-native";
import { Page, Tag, c, s } from "../../shared/ui";

export function SignInScreen({
  loading,
  error,
  onSignIn,
}: {
  loading: boolean;
  error: string;
  onSignIn: () => void;
}) {
  return (
    <Page>
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          paddingHorizontal: 22,
          gap: 18,
        }}
      >
        <View style={{ gap: 8 }}>
          <View style={s.row}>
            <Tag who="나" />
            <Tag who="너" />
            <Tag who="우리" />
          </View>
          <Text style={{ fontSize: 28, fontWeight: "700", color: c.ink }}>
            데이위브
          </Text>
          <Text style={[s.body, { color: c.muted }]}>
            {loading
              ? "계정 확인 중…"
              : "내 근무표와 함께할 날을 한눈에 보세요."}
          </Text>
        </View>
        {!loading && (
          <Apple.AppleAuthenticationButton
            buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={12}
            style={{ height: 48 }}
            onPress={onSignIn}
          />
        )}
        {!!error && (
          <View style={s.errorBox}>
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}
      </View>
    </Page>
  );
}
