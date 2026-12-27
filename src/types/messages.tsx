export interface Operator {
  _id: string;
  name: string;
  accountType: 'Campaigner' | string;
  image: string;
  firstName: string;
  lastName: string;
  description: string;
  email: string;
  country: string;
  state: string;
  city: string;
  lastSeen: string;
  orgRole: 'admin' | 'member' | string;
  status: 'Accepted' | 'Pending' | 'Rejected' | string;
  invitedAt: string;
  respondedAt: string;
  access: string[];
}
