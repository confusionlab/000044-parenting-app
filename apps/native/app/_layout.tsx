import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import nunitoExtraBoldFont from "../assets/fonts/Nunito-ExtraBold.ttf";
import nunitoRegularFont from "../assets/fonts/Nunito-Regular.ttf";

export default function AppLayout() {
  const [fontsLoaded] = useFonts({
    "Nunito-Regular": nunitoRegularFont,
    "Nunito-ExtraBold": nunitoExtraBoldFont,
  });

  if (!fontsLoaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false }} />
    </GestureHandlerRootView>
  );
}
