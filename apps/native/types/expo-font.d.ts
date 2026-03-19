declare module "expo-font" {
  export function useFonts(
    map: Record<string, number>,
  ): [loaded: boolean, error: Error | null];
}
