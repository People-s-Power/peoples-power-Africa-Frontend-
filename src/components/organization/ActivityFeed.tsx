import React from 'react';
import { useQuery } from '@apollo/client';
import { ACTIVITIES } from "@/workspace/apollo/queries/orgQuery";
import { apollo } from 'apollo';
import { Loader, Timeline } from 'rsuite';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import {  
  PlusCircle, 
  Edit, 
  Trash2, 
  CreditCard, 
  UserPlus, 
  CheckCircle, 
  XCircle, 
  ArrowRightLeft, 
  Settings,
  Flag,
  Calendar,
  Megaphone,
  Trophy,
  Users,
  ListTodo,
  CalendarCheck
} from 'lucide-react';
 
dayjs.extend(relativeTime);

interface ActivityFeedProps {
  orgId?: string;
  activities?: any[];
  loading?: boolean;
}

const ActivityFeed: React.FC<ActivityFeedProps> = ({ orgId, activities: propActivities, loading: propLoading }) => {
  const { data, loading: queryLoading, error } = useQuery(ACTIVITIES, {
    variables: { orgId, page: 1, limit: 50 },
    client: apollo,
    fetchPolicy: 'network-only',
    skip: !!propActivities || !orgId
  });

  const loading = propLoading !== undefined ? propLoading : queryLoading;
  const activities = propActivities || data?.getOrgActivities?.activities || [];

  const getIcon = (type: string, item: string) => {
    switch (type) {
      case 'CREATE': return <PlusCircle className="text-green-500" size={18} />;
      case 'EDIT': return <Edit className="text-blue-500" size={18} />;
      case 'DELETE': return <Trash2 className="text-red-500" size={18} />;
      case 'PAYMENT': return <CreditCard className="text-emerald-500" size={18} />;
      case 'INVITE': return <UserPlus className="text-purple-500" size={18} />;
      case 'ACCEPT': return <CheckCircle className="text-green-600" size={18} />;
      case 'REJECT': return <XCircle className="text-rose-500" size={18} />;
      case 'MOVE': return <ArrowRightLeft className="text-amber-500" size={18} />;
      case 'UPDATE_SETTINGS': return <Settings className="text-slate-500" size={18} />;
      default:
        switch (item) {
          case 'POST': return <Megaphone size={18} />;
          case 'PETITION': return <Flag size={18} />;
          case 'EVENT': return <Calendar size={18} />;
          case 'VICTORY': return <Trophy size={18} />;
          case 'TEAM_MEMBER': return <Users size={18} />;
          case 'TASK': return <ListTodo size={18} />;
          case 'APPOINTMENT': return <CalendarCheck size={18} />;
          default: return <PlusCircle size={18} />;
        }
    }
  };

  if (loading && activities.length === 0) return <div className="p-10 flex justify-center"><Loader content="Loading activities..." vertical /></div>;
  if (error && activities.length === 0) return <div className="p-10 text-center text-red-500">Failed to load activity feed.</div>;
  
  if (activities.length === 0) {
    return (
      <div className="p-12 text-center bg-gray-50 rounded-3xl border border-dashed border-gray-200">
        <div className="bg-gray-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400">
          <Calendar size={32} />
        </div>
        <h3 className="text-lg font-bold text-gray-900 mb-1">No activity yet</h3>
        <p className="text-gray-500">When your team takes action, they will appear here.</p>
      </div>
    );
  }

  return (
    <div className="animate__animated animate__fadeIn">
      <Timeline className="custom-timeline">
        {activities.map((activity: any, idx: number) => (
          <Timeline.Item 
            key={activity.id || activity._id || idx} 
            dot={
              <div className="bg-white p-1 rounded-full shadow-sm border border-gray-100">
                {getIcon(activity.activity_type, activity.item)}
              </div>
            }
          >
            <div className="ml-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <p className="text-gray-900 font-medium leading-relaxed">
                    {activity.text}
                  </p>
                  <div className="flex items-center gap-3 mt-2">
                    {activity.authorId && (
                      <div className="flex items-center gap-2">
                        <img 
                          src={activity.authorId.image || '/images/user.png'} 
                          alt="" 
                          className="w-5 h-5 rounded-full object-cover"
                        />
                        <span className="text-sm font-semibold text-gray-700">
                          {activity.authorId.name}
                        </span>
                      </div>
                    )}
                    <span className="text-xs text-gray-400">
                      {dayjs(activity.createdAt).fromNow()}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </Timeline.Item>
        ))}
      </Timeline>

      <style jsx global>{`
        .custom-timeline .rs-timeline-item-content {
          padding-bottom: 2rem;
        }
        .custom-timeline .rs-timeline-item-tail {
          border-left: 2px dashed #f3f4f6;
          top: 30px;
        }
        .custom-timeline .rs-timeline-item-dot {
          left: -4px;
        }
      `}</style>
    </div>
  );
};

export default ActivityFeed;
