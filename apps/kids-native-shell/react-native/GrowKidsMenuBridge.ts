import { NativeEventEmitter, NativeModules } from "react-native";

type RequestKind = "action" | "ticket";

export type ChildMenuStatePayload = {
  bootstrap: ChildBootstrap | null;
  runtimeErrorMessage: string | null;
};

export type ChildMenuRequestResultPayload = {
  requestKind: RequestKind;
  success: boolean;
  message?: string | null;
};

type GrowKidsMenuBridgeModule = {
  closeMenu(): void;
  refreshSnapshot(): void;
  requestActionCredit(actionDefinitionId: string, noteText?: string | null): void;
  requestTicket(ticketDefinitionId: string): void;
};

const bridgeModule = NativeModules.GrowKidsMenuBridge as GrowKidsMenuBridgeModule;

export const growKidsMenuBridge = bridgeModule;
export const growKidsMenuEvents = new NativeEventEmitter(
  NativeModules.GrowKidsMenuBridge,
);

export type ChildBootstrap = {
  launchContext: {
    familyId: string;
    childId: string;
    platform: string;
    channel: string;
    launchedAt: string;
  };
  snapshot: {
    family: {
      id: string;
      name: string;
      timezone: string;
      activeConfigVersionId?: string | null;
      createdAt: string;
    };
    child: {
      id: string;
      familyId: string;
      name: string;
      colorHex: string;
      avatarEmoji: string;
      selectedCharacterId: string;
      characterDisplayName: string;
      createdAt: string;
      sortOrder: number;
    };
    pointTypes: Array<{
      id: string;
      familyId: string;
      name: string;
      icon: string;
      status: string;
      sortOrder: number;
    }>;
    balances: Record<string, number>;
    todayPointsSummary: {
      total: number;
      featured?: {
        pointTypeId: string;
        pointTypeName: string;
        amount: number;
      } | null;
      byPointType: Array<{
        pointTypeId: string;
        pointTypeName: string;
        amount: number;
      }>;
    };
    recentActivity: Array<{
      id: string;
      childId: string;
      occurredAt: string;
      title: string;
      subtitle: string;
      kind: string;
    }>;
    activeQuests: Array<{
      questId: string;
      ownerScopeType: string;
      ownerScopeId: string;
      currentValue: number;
      targetValue: number;
      isCompleted: boolean;
      activatedAt: string;
      questName: string;
      challengeLabel: string;
      progressLabel: string;
      unlockDefinitionId?: string | null;
      unlockName?: string | null;
    }>;
    plannedQuests: Array<{
      questId: string;
      ownerScopeType: string;
      ownerScopeId: string;
      queuePosition: number;
      state: string;
      questName: string;
      currentValue: number;
      targetValue: number;
      progressLabel: string;
      activatedAt?: string | null;
      completedAt?: string | null;
      unlockDefinitionId?: string | null;
      unlockName?: string | null;
    }>;
    completedQuests: Array<{
      questId: string;
      ownerScopeType: string;
      ownerScopeId: string;
      queuePosition: number;
      state: string;
      questName: string;
      currentValue: number;
      targetValue: number;
      progressLabel: string;
      activatedAt?: string | null;
      completedAt?: string | null;
      unlockDefinitionId?: string | null;
      unlockName?: string | null;
    }>;
    canceledQuests: Array<{
      questId: string;
      ownerScopeType: string;
      ownerScopeId: string;
      queuePosition: number;
      state: string;
      questName: string;
      currentValue: number;
      targetValue: number;
      progressLabel: string;
      activatedAt?: string | null;
      completedAt?: string | null;
      unlockDefinitionId?: string | null;
      unlockName?: string | null;
    }>;
    availableActions: Array<{
      id: string;
      familyId: string;
      name: string;
      pointTypeId: string;
      pointsAwarded: number;
      categoryId?: string | null;
      rateLimitPolicy: unknown;
      status: string;
      sortOrder: number;
      availability: {
        allowed: boolean;
        nextAvailableAt?: string | null;
        windowUsage: number;
      };
    }>;
    ticketCatalog: Array<{
      id: string;
      familyId: string;
      name: string;
      pointTypeId: string;
      costPoints: number;
      status: string;
      sortOrder: number;
      categoryId?: string | null;
      affordable: boolean;
      availability: {
        allowed: boolean;
        nextAvailableAt?: string | null;
        windowUsage: number;
      };
    }>;
    generatedAt: string;
  };
};
