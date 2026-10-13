export type ProfileSubscription = 'active' | 'inactive' | 'none' | null;
export type ProfilePlan = 'subscriber' | 'free';

export interface ProfilePlanAction {
  label: string;
  isCurrent: boolean;
  disabled: true;
}

export interface ProfileSubscriptionView {
  currentPlan: ProfilePlan | null;
  currentPlanLabel: string;
  availabilityMessage: string;
  actions: Record<ProfilePlan, ProfilePlanAction>;
}

export function getProfileSubscriptionView(subscription: ProfileSubscription): ProfileSubscriptionView {
  const currentPlan: ProfilePlan | null = subscription === null
    ? null
    : subscription === 'active'
      ? 'subscriber'
      : 'free';

  const actionFor = (plan: ProfilePlan): ProfilePlanAction => {
    const isCurrent = currentPlan === plan;
    return {
      label: isCurrent
        ? 'Current Plan'
        : subscription === null
          ? 'Sign in to view plan'
          : 'Plan changes unavailable',
      isCurrent,
      disabled: true,
    };
  };

  return {
    currentPlan,
    currentPlanLabel: currentPlan === null
      ? 'Sign in to view your plan'
      : currentPlan === 'subscriber'
        ? 'Subscriber'
        : 'Free Tier',
    availabilityMessage: currentPlan === null
      ? 'Sign in to see which plan is active for your account.'
      : 'Plan changes are not available here yet.',
    actions: {
      subscriber: actionFor('subscriber'),
      free: actionFor('free'),
    },
  };
}
