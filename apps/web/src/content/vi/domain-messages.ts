type FindingCopy = Readonly<{ message: string; recommendation?: string }>;

const findingLabels: Readonly<Record<string, string>> = {
  BATTERY_RETURN_RESERVE_NOT_MET: 'Pin dự phòng quay về không đạt yêu cầu',
  BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY: 'Ước tính tiêu thụ vượt dung lượng pin',
  RESTRICTED_ZONE_INTERSECTION_PROHIBITED: 'Lộ trình giao khu vực cấm bay',
  RESTRICTED_ZONE_INTERSECTION_WARNING: 'Lộ trình giao khu vực cần lưu ý',
  RESTRICTED_ZONE_PROXIMITY_WARNING: 'Lộ trình ở gần khu vực cấm bay',
  TERRAIN_CLEARANCE_LOW: 'Khoảng hở địa hình thấp',
  TERRAIN_COVERAGE_LOW: 'Mức bao phủ địa hình thấp',
  TERRAIN_DATA_LOW_RESOLUTION: 'Dữ liệu địa hình có độ phân giải thấp',
  TERRAIN_DATA_UNAVAILABLE: 'Không có dữ liệu địa hình',
  TERRAIN_ELEVATION_CHANGE_LARGE: 'Địa hình thay đổi độ cao lớn',
  TERRAIN_ROUTE_BELOW_SURFACE_ESTIMATE: 'Lộ trình thấp hơn bề mặt địa hình ước tính',
  WEATHER_CONFIDENCE_LOW: 'Mức tin cậy thời tiết thấp',
  WEATHER_DATA_QUALITY_REDUCED: 'Chất lượng dữ liệu thời tiết giảm',
  WEATHER_GUST_LIMIT_APPROACHING: 'Gió giật gần giới hạn vận hành',
  WEATHER_GUST_LIMIT_EXCEEDED: 'Gió giật vượt giới hạn vận hành',
  WEATHER_LOW_VISIBILITY_ADVISORY: 'Tầm nhìn dự báo thấp',
  WEATHER_PRECIPITATION_ADVISORY: 'Có khả năng mưa trên lộ trình',
  WEATHER_WIND_LIMIT_APPROACHING: 'Gió gần giới hạn vận hành',
  WEATHER_WIND_LIMIT_EXCEEDED: 'Gió vượt giới hạn vận hành',
};

const findingCopy: Readonly<Record<string, FindingCopy>> = {
  BATTERY_RETURN_RESERVE_NOT_MET: {
    message: 'Pin không đủ cho lộ trình với mức dự phòng đã chọn.',
    recommendation:
      'Giảm tỷ lệ dự phòng, rút ngắn lộ trình hoặc thời gian bay treo, hoặc chọn pin phù hợp rồi phân tích lại.',
  },
  BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY: {
    message: 'Ước tính mức cao vượt quá dung lượng pin khả dụng.',
    recommendation: 'Giảm yêu cầu nhiệm vụ hoặc dùng pin phù hợp, sau đó chạy phân tích mới.',
  },
  RESTRICTED_ZONE_INTERSECTION_PROHIBITED: {
    message: 'Chặng lộ trình này giao cắt khu vực hạn chế cấm bay.',
    recommendation: 'Điều chỉnh lộ trình hoặc điểm hành trình để tránh khu vực hạn chế.',
  },
  RESTRICTED_ZONE_INTERSECTION_WARNING: {
    message: 'Chặng lộ trình này giao cắt khu vực hạn chế cần lưu ý.',
    recommendation: 'Xem điều kiện hoặc giấy phép của khu vực và cân nhắc đổi lộ trình.',
  },
  RESTRICTED_ZONE_PROXIMITY_WARNING: {
    message: 'Chặng lộ trình này ở gần khu vực hạn chế cấm bay.',
    recommendation: 'Tăng khoảng cách giữa lộ trình và ranh giới khu vực hạn chế.',
  },
  SAFETY_BATTERY_CAPACITY_INSUFFICIENT: {
    message: 'Ước tính mức cao vượt quá dung lượng pin khả dụng.',
    recommendation: 'Giảm yêu cầu nhiệm vụ hoặc dùng pin phù hợp, sau đó chạy phân tích mới.',
  },
  SAFETY_BATTERY_CONFIDENCE: {
    message: 'Mức tin cậy của ước tính pin bị giảm.',
    recommendation: 'Kiểm tra tải trọng, tình trạng pin và dữ liệu thời tiết trước chuyến bay.',
  },
  SAFETY_BATTERY_RETURN_RESERVE_NOT_MET: {
    message: 'Ước tính mức cao không giữ được mức dự phòng quay về đã cấu hình.',
    recommendation: 'Giảm yêu cầu nhiệm vụ hoặc dùng pin phù hợp, sau đó chạy phân tích mới.',
  },
  SAFETY_RESTRICTED_ZONE_PROHIBITED_INTERSECTION: {
    message: 'Lộ trình giao cắt khu vực hạn chế cấm bay.',
    recommendation: 'Điều chỉnh lộ trình hoặc điểm hành trình để tránh khu vực cấm.',
  },
  SAFETY_RESTRICTED_ZONE_PROXIMITY: {
    message: 'Lộ trình ở gần khu vực hạn chế cấm bay.',
    recommendation: 'Tăng khoảng cách giữa lộ trình và ranh giới khu vực hạn chế.',
  },
  SAFETY_RESTRICTED_ZONE_WARNING_INTERSECTION: {
    message: 'Lộ trình giao cắt khu vực hạn chế cần lưu ý.',
    recommendation: 'Xem điều kiện của khu vực hoặc đổi chặng lộ trình.',
  },
  SAFETY_TERRAIN_CLEARANCE: {
    message: 'Đã phát hiện cảnh báo khoảng hở địa hình trên lộ trình.',
    recommendation: 'Xem lại độ cao lộ trình và dữ liệu địa hình trước chuyến bay.',
  },
  SAFETY_TERRAIN_DATA_QUALITY: {
    message: 'Mức bao phủ hoặc độ phân giải dữ liệu địa hình bị giảm.',
    recommendation: 'Xem mức bao phủ địa hình và chạy lại phân tích khi có dữ liệu tốt hơn.',
  },
  SAFETY_WEATHER_DATA_QUALITY: {
    message: 'Chất lượng dữ liệu thời tiết bị giảm.',
    recommendation: 'Làm mới phân tích gần giờ khởi hành hơn và kiểm tra điều kiện tại chỗ.',
  },
  SAFETY_WEATHER_GUST_LIMIT_EXCEEDED: {
    message: 'Gió giật dự báo vượt giới hạn gió của drone.',
    recommendation: 'Đổi thời gian hoặc lộ trình dự kiến, sau đó chạy phân tích mới.',
  },
  SAFETY_WEATHER_LOW_VISIBILITY: {
    message: 'Dự báo tầm nhìn thấp gần lộ trình.',
    recommendation: 'Xác nhận điều kiện quan sát trước chuyến bay.',
  },
  SAFETY_WEATHER_PRECIPITATION: {
    message: 'Dự báo có mưa gần lộ trình.',
    recommendation: 'Xem thời tiết hiện tại và hướng dẫn vận hành drone trước chuyến bay.',
  },
  SAFETY_WEATHER_WIND_APPROACHING_LIMIT: {
    message: 'Gió dự báo đang tiến gần giới hạn vận hành của drone.',
    recommendation: 'Xem điều kiện gần giờ khởi hành và cân nhắc thời gian bay khác.',
  },
  SAFETY_WEATHER_WIND_LIMIT_EXCEEDED: {
    message: 'Gió duy trì dự báo vượt giới hạn gió của drone.',
    recommendation: 'Đổi thời gian hoặc lộ trình dự kiến, sau đó chạy phân tích mới.',
  },
  TERRAIN_CLEARANCE_LOW: {
    message: 'Khoảng hở địa hình ước tính thấp hơn ngưỡng lập kế hoạch đã cấu hình.',
    recommendation: 'Xem lại độ cao lộ trình và hồ sơ địa hình trước chuyến bay.',
  },
  TERRAIN_COVERAGE_LOW: {
    message: 'Mức bao phủ dữ liệu địa hình thấp hơn yêu cầu.',
    recommendation: 'Xem phần dữ liệu địa hình còn thiếu và kiểm tra lộ trình trước chuyến bay.',
  },
  TERRAIN_DATA_LOW_RESOLUTION: {
    message: 'Độ phân giải dữ liệu địa hình thấp hơn yêu cầu lập kế hoạch.',
    recommendation: 'Dùng dữ liệu địa hình có độ phân giải phù hợp trước khi dựa vào ước tính này.',
  },
  TERRAIN_DATA_UNAVAILABLE: {
    message: 'Dữ liệu địa hình không khả dụng cho lộ trình.',
    recommendation: 'Chạy phân tích mới khi có dữ liệu địa hình và kiểm tra điều kiện tại chỗ.',
  },
  TERRAIN_ELEVATION_CHANGE_LARGE: {
    message: 'Độ cao địa hình thay đổi đáng kể giữa các mẫu lộ trình gần nhau.',
    recommendation: 'Xem thay đổi địa hình và độ cao lộ trình dự kiến trước chuyến bay.',
  },
  TERRAIN_ROUTE_BELOW_SURFACE_ESTIMATE: {
    message: 'Độ cao lộ trình dự kiến thấp hơn bề mặt địa hình ước tính tại mẫu này.',
    recommendation: 'Xem lại độ cao lộ trình và dữ liệu địa hình trước chuyến bay.',
  },
  WEATHER_CONFIDENCE_LOW: {
    message: 'Mức tin cậy của dữ liệu thời tiết cho phân tích này bị giảm.',
    recommendation: 'Làm mới phân tích gần giờ khởi hành hơn và kiểm tra điều kiện tại chỗ.',
  },
  WEATHER_DATA_QUALITY_REDUCED: {
    message:
      'Một số mẫu thời tiết đã cũ, không khả dụng, không được hỗ trợ hoặc thiếu trường bắt buộc.',
    recommendation: 'Làm mới phân tích gần giờ khởi hành hơn và kiểm tra điều kiện tại chỗ.',
  },
  WEATHER_GUST_LIMIT_APPROACHING: {
    message: 'Gió giật đang tiến gần giới hạn gió hiệu dụng của drone.',
    recommendation: 'Xem điều kiện gần giờ khởi hành và cân nhắc thời gian bay phù hợp hơn.',
  },
  WEATHER_GUST_LIMIT_EXCEEDED: {
    message: 'Gió giật vượt giới hạn gió hiệu dụng của drone.',
    recommendation: 'Đổi thời gian hoặc lộ trình dự kiến, sau đó chạy phân tích mới.',
  },
  WEATHER_LOW_VISIBILITY_ADVISORY: {
    message: 'Dự báo tầm nhìn thấp gần mẫu lộ trình này.',
    recommendation:
      'Xác nhận điều kiện quan sát trước chuyến bay và hoãn nếu tầm nhìn không phù hợp.',
  },
  WEATHER_PRECIPITATION_ADVISORY: {
    message: 'Dự báo có mưa gần mẫu lộ trình này.',
    recommendation: 'Xem thời tiết hiện tại và hướng dẫn vận hành drone trước chuyến bay.',
  },
  WEATHER_WIND_LIMIT_APPROACHING: {
    message: 'Gió đang tiến gần giới hạn gió hiệu dụng của drone.',
    recommendation: 'Xem điều kiện gần giờ khởi hành và cân nhắc thời gian bay phù hợp hơn.',
  },
  WEATHER_WIND_BLOCKER: {
    message: 'Gió vượt giới hạn gió hiệu dụng của drone.',
    recommendation: 'Đổi thời gian hoặc lộ trình dự kiến, sau đó chạy phân tích mới.',
  },
  WEATHER_WIND_LIMIT_EXCEEDED: {
    message: 'Gió vượt giới hạn gió hiệu dụng của drone.',
    recommendation: 'Đổi thời gian hoặc lộ trình dự kiến, sau đó chạy phân tích mới.',
  },
};

const analysisFailureMessages: Readonly<Record<string, string>> = {
  ANALYSIS_BATTERY_ESTIMATION_FAILED: 'Không thể hoàn tất ước tính pin cho phân tích này.',
  ANALYSIS_ENQUEUE_FAILED: 'Dịch vụ phân tích chưa tiếp nhận yêu cầu. Hãy thử lại sau.',
  ANALYSIS_JOB_INVALID:
    'Kế hoạch đã thay đổi hoặc thiếu dữ liệu cần thiết. Hãy kiểm tra và phân tích lại.',
  ANALYSIS_PROCESSING_FAILED: 'Phân tích bị gián đoạn. Hãy thử lại sau.',
  ANALYSIS_RESTRICTED_ZONE_FAILED: 'Không thể hoàn tất phân tích khu vực hạn chế.',
  ANALYSIS_SAFETY_EVALUATION_FAILED: 'Không thể hoàn tất đánh giá quy tắc an toàn.',
  ANALYSIS_STATE_CONFLICT: 'Phân tích không còn ở trạng thái có thể xử lý.',
  ANALYSIS_WEATHER_FAILED: 'Không thể thu thập dữ liệu thời tiết cho phân tích này.',
  BATTERY_ESTIMATION_UNAVAILABLE: 'Không đủ dữ liệu pin để hoàn tất ước tính cho kế hoạch bay này.',
  ELEVATION_DATA_UNAVAILABLE: 'Không đủ dữ liệu địa hình để hoàn tất phân tích tại thời điểm này.',
  ELEVATION_PROVIDER_RATE_LIMITED:
    'Dịch vụ địa hình đang giới hạn yêu cầu. Hãy thử lại sau ít phút.',
  ELEVATION_PROVIDER_TIMEOUT: 'Dịch vụ địa hình phản hồi quá chậm. Hãy thử lại sau ít phút.',
  ELEVATION_PROVIDER_UNAVAILABLE: 'Dịch vụ địa hình hiện không khả dụng. Hãy thử lại sau ít phút.',
  RESTRICTED_ZONE_ANALYSIS_FAILED:
    'Không thể hoàn tất phân tích khu vực hạn chế tại thời điểm này.',
  RESTRICTED_ZONE_DATA_UNAVAILABLE: 'Dữ liệu khu vực hạn chế cần thiết hiện không khả dụng.',
  WEATHER_FORECAST_FETCH_FAILED: 'Không thể lấy đủ dữ liệu dự báo thời tiết cho lộ trình này.',
  WEATHER_FORECAST_WINDOW_UNAVAILABLE: 'Chưa có dữ liệu dự báo phù hợp cho thời gian bay đã chọn.',
  WEATHER_FORECAST_TIME_UNSUPPORTED:
    'Thời gian dự kiến nằm ngoài khoảng dự báo thời tiết được hỗ trợ.',
  WEATHER_MINIMUM_COVERAGE_NOT_MET:
    'Dữ liệu dự báo chưa bao phủ đủ lộ trình để hoàn tất phân tích.',
  WEATHER_PROVIDER_RATE_LIMITED:
    'Dịch vụ thời tiết đang giới hạn yêu cầu. Hãy thử lại sau ít phút.',
  WEATHER_PROVIDER_TIMEOUT: 'Dịch vụ thời tiết phản hồi quá chậm. Hãy thử lại sau ít phút.',
  WEATHER_PROVIDER_UNAVAILABLE: 'Dịch vụ thời tiết hiện không khả dụng. Hãy thử lại sau ít phút.',
  WEATHER_PROVIDER_TEMPORARY_UNAVAILABLE:
    'Dịch vụ thời tiết tạm thời chưa phản hồi đầy đủ. Hãy thử phân tích lại.',
  WEATHER_RESPONSE_INVALID: 'Dữ liệu thời tiết nhận được không thể được xác minh an toàn.',
  WEATHER_ROUTE_COVERAGE_INCOMPLETE: 'Dữ liệu thời tiết chưa bao phủ một phần lộ trình đã lưu.',
  WEATHER_SAMPLE_SELECTION_FAILED:
    'Không thể xác định các điểm lấy mẫu thời tiết cho lộ trình này.',
  WEATHER_SNAPSHOT_PERSISTENCE_FAILED: 'Không thể lưu kết quả thời tiết. Hãy thử phân tích lại.',
};

const batteryAssumptions: Readonly<Record<string, string>> = {
  'Only positive planned altitude gain is penalized; descent is not treated as regenerative energy.':
    'Chỉ phần tăng độ cao dự kiến mới bị tính thêm; hạ độ cao không được xem là năng lượng tái tạo.',
  'Payload is unknown and is not replaced with an invented payload value.':
    'Không có dữ liệu tải trọng và hệ thống không tự tạo giá trị thay thế.',
  'Payload uses a bounded linear ratio against an immutable reference payload.':
    'Tải trọng được so với mức tham chiếu trong phạm vi giới hạn.',
  'Temperature is a versioned battery-efficiency heuristic and not a manufacturer operating-range assessment.':
    'Nhiệt độ được dùng để điều chỉnh ước tính hiệu suất pin; đây không phải đánh giá dải vận hành của nhà sản xuất.',
  'Temperature uses a versioned MVP battery-efficiency heuristic, not a manufacturer chemistry or operating-range model.':
    'Nhiệt độ được dùng để ước tính hiệu suất pin, không phải để đánh giá hóa học pin hoặc dải vận hành của nhà sản xuất.',
  'Temperature was unavailable; expected efficiency is neutral and the upper band is widened.':
    'Không có dữ liệu nhiệt độ; hiệu suất kỳ vọng được giữ trung tính và biên trên được mở rộng.',
  'The battery estimate needs a positive nominal flight-time basis.':
    'Ước tính pin cần thời gian bay danh định lớn hơn không làm cơ sở.',
  'This MVP model estimates consumption from nominal flight time, not an electrochemical model.':
    'Mức tiêu thụ được ước tính từ thời gian bay danh định, không phải từ mô hình điện hóa.',
  'Upper consumption is conservative but is not a guaranteed worst case.':
    'Mức tiêu thụ cao được tính thận trọng nhưng không bảo đảm là trường hợp xấu nhất.',
  'Weather was unavailable; expected wind is neutral and the upper band is widened.':
    'Không có dữ liệu thời tiết; gió kỳ vọng được giữ trung tính và biên trên được mở rộng.',
  'Wind uses duration-weighted sustained samples and worst sustained or gust conditions for the upper band.':
    'Gió dùng mẫu duy trì có trọng số theo thời lượng và điều kiện gió duy trì hoặc gió giật xấu nhất cho biên trên.',
};

const batteryFactorLabels: Readonly<Record<string, string>> = {
  climb: 'Leo cao',
  payload: 'Tải trọng',
  temperature: 'Nhiệt độ',
  wind: 'Gió',
};

const routeDiagnosticMessages: Readonly<Record<string, string>> = {
  SELF_INTERSECTION: 'Các chặng lộ trình đi không liền kề đang giao cắt nhau.',
  ZERO_LENGTH_SEGMENT: 'Chặng lộ trình có tọa độ đầu và cuối giống nhau.',
};

const validationIssueMessages: Readonly<Record<string, string>> = {
  COORDINATE_INVALID: 'Tọa độ không hợp lệ.',
  DUPLICATE_RULE_CODE: 'Mã quy tắc bị trùng.',
  BLOCKER_PRECEDENCE_INVALID: 'Loại quy tắc và trạng thái chặn chưa nhất quán.',
  GEOMETRY_TOO_COMPLEX: 'Hình học vượt quá giới hạn độ phức tạp được hỗ trợ.',
  GEOMETRY_TYPE_INVALID: 'Loại hình học không hợp lệ.',
  HOLE_INVALID: 'Phần rỗng bên trong đa giác không hợp lệ.',
  IMPORT_INVALID: 'Đối tượng nhập không hợp lệ.',
  INVALID_BASE_SCORE: 'Điểm cơ sở không hợp lệ.',
  INVALID_CATEGORY_CAP: 'Giới hạn điểm theo nhóm phải nằm trong khoảng từ 0 đến 100.',
  INVALID_EFFECTIVE_WINDOW: 'Khoảng thời gian hiệu lực không hợp lệ.',
  INVALID_PENALTY_CAP: 'Điểm trừ tối đa phải lớn hơn hoặc bằng điểm trừ cơ sở.',
  INVALID_EVIDENCE: 'Dữ liệu bằng chứng của quy tắc chứa trường không được hỗ trợ.',
  INVALID_STATUS_THRESHOLD: 'Ngưỡng trạng thái không hợp lệ.',
  INVALID_THRESHOLD: 'Ngưỡng quy tắc không hợp lệ.',
  INVALID_VERSION: 'Phiên bản không hợp lệ.',
  MISSING_FINDING_CODE: 'Bộ đánh giá “Mã phát hiện” cần ít nhất một mã phát hiện.',
  MISSING_METADATA: 'Thiếu metadata bắt buộc.',
  MISSING_RULE_EXPLANATION: 'Quy tắc cần có mã lý do, thông báo và khuyến nghị.',
  UNKNOWN_FINDING_CODE:
    'Mã phát hiện không còn trong danh mục tính điểm. Hãy xác minh trước khi phát hành.',
  MULTIPOLYGON_OVERLAP: 'Các đa giác đang chồng lấn nhau.',
  NEGATIVE_PENALTY: 'Điểm trừ cơ sở phải lớn hơn hoặc bằng 0.',
  NO_SCORING_RULES: 'Hãy thêm và bật ít nhất một quy tắc trừ điểm.',
  NO_ENABLED_BLOCKERS: 'Không có quy tắc chặn nào đang được bật.',
  RING_INVALID: 'Vòng đa giác không hợp lệ.',
  SELF_INTERSECTION: 'Hình học không được tự giao cắt.',
  SCHEMA_VERSION_MISMATCH: 'Phiên bản cấu trúc của quy tắc chưa khớp với bộ quy tắc.',
  RULE_TYPE_NOT_EVALUATED: 'Loại quy tắc này chưa được bộ phân tích MVP thực thi.',
  UNSUPPORTED_SCHEMA_VERSION: 'Phiên bản cấu trúc quy tắc không được hỗ trợ.',
  UNSUPPORTED_OPERATOR: 'Toán tử quy tắc không được hỗ trợ.',
  UNSUPPORTED_RULE: 'Loại hoặc nhóm quy tắc không được hỗ trợ.',
};

const dashboardAlertCopy: Readonly<
  Record<string, Readonly<{ cta: string; description: string; title: string }>>
> = {
  ANALYSIS_FAILED: {
    cta: 'Xem kế hoạch',
    description: 'Một kế hoạch không thể phân tích. Hãy xem lỗi trước khi thử lại.',
    title: 'Phân tích cần được xem xét',
  },
  ANALYSIS_INPUT_STALE: {
    cta: 'Xem kế hoạch',
    description: 'Kế hoạch đã thay đổi sau lần phân tích mới nhất. Hãy chạy phân tích mới.',
    title: 'Kế hoạch đã thay đổi sau phân tích',
  },
  BLOCKING_FINDINGS: {
    cta: 'Xem báo cáo',
    description: 'Kế hoạch có vấn đề chặn và không thể được đánh dấu sẵn sàng.',
    title: 'Cần xem xét vấn đề chặn',
  },
  DRAFT_PLAN_INCOMPLETE: {
    cta: 'Tiếp tục kế hoạch',
    description: 'Kế hoạch vẫn là bản nháp và chưa được đánh giá đầy đủ.',
    title: 'Tiếp tục kế hoạch nháp',
  },
  DRONE_MISSING_BATTERY: {
    cta: 'Thêm pin',
    description: 'Có drone đang hoạt động cần pin đang hoạt động trước khi lập kế hoạch.',
    title: 'Cần thiết lập pin',
  },
  HISTORICAL_POLICY_VERSION: {
    cta: 'Xem báo cáo',
    description:
      'Các báo cáo cũ vẫn giữ nguyên. Lần phân tích tiếp theo có thể dùng bộ quy tắc mới hơn.',
    title: 'Phiên bản chính sách lịch sử',
  },
  LOW_BATTERY_HEALTH: {
    cta: 'Xem pin',
    description: 'Có pin đang hoạt động có sức khỏe thấp hơn ngưỡng cảnh báo của trang tổng quan.',
    title: 'Sức khỏe pin thấp',
  },
  NO_ACTIVE_DRONE: {
    cta: 'Thêm drone đầu tiên',
    description: 'Hãy thêm drone trước khi tạo kế hoạch bay.',
    title: 'Không có drone đang hoạt động',
  },
  PROVIDER_DATA_OUTDATED: {
    cta: 'Xem báo cáo',
    description: 'Dữ liệu dùng trong báo cáo đã cũ. Hãy phân tích lại trước chuyến bay.',
    title: 'Dữ liệu báo cáo đã cũ',
  },
  UPCOMING_PLAN_NOT_READY: {
    cta: 'Xem kế hoạch',
    description: 'Kế hoạch sắp đến giờ nhưng chưa ở trạng thái Sẵn sàng.',
    title: 'Kế hoạch sắp tới chưa sẵn sàng',
  },
};

const dashboardActionLabels: Readonly<Record<string, string>> = {
  ADD_DRONE: 'Thêm drone',
  'Add drone': 'Thêm drone',
  CONTINUE_DRAFT: 'Tiếp tục bản nháp',
  'Continue latest draft': 'Tiếp tục bản nháp mới nhất',
  'Continue planning': 'Tiếp tục lập kế hoạch',
  CREATE_FLIGHT_PLAN: 'Tạo kế hoạch bay',
  'Create flight plan': 'Tạo kế hoạch bay',
  'Edit plan': 'Chỉnh sửa kế hoạch',
  'Open report': 'Mở báo cáo',
  'Review analysis error': 'Xem lỗi phân tích',
  'Review findings': 'Xem các phát hiện',
  'View analysis progress': 'Xem tiến trình phân tích',
  'View flight plan': 'Xem kế hoạch bay',
  'View report': 'Xem báo cáo',
  VIEW_DRONES: 'Xem drone',
  'View drones': 'Xem drone',
  VIEW_FLIGHT_PLANS: 'Xem kế hoạch bay',
  'View flight plans': 'Xem kế hoạch bay',
};

export function getFindingMessage(code: string, fallback: string): string {
  void fallback;
  return findingCopy[code]?.message ?? 'Phát hiện này cần được kiểm tra.';
}

export function getFindingLabel(code: string): string {
  return findingLabels[code] ?? 'Phát hiện cần kiểm tra';
}

export function getFindingRecommendation(code: string, fallback: string | null): string | null {
  void fallback;
  return (
    findingCopy[code]?.recommendation ?? 'Xem lại dữ liệu liên quan và chạy phân tích mới nếu cần.'
  );
}

export function getAnalysisFailureMessage(code: string): string {
  return (
    analysisFailureMessages[code] ??
    'Không thể hoàn tất phân tích. Hãy kiểm tra kế hoạch rồi thử lại.'
  );
}

export function getBatteryAssumption(value: string): string {
  return batteryAssumptions[value] ?? 'Giả định dùng để ước tính pin này cần được xem xét.';
}

export function getBatteryFactorLabel(value: string): string {
  return batteryFactorLabels[value] ?? 'Yếu tố ước tính khác';
}

export function getRouteDiagnosticMessage(code: string): string {
  return routeDiagnosticMessages[code] ?? 'Lộ trình có vấn đề cần được xem xét.';
}

export function getValidationIssueMessage(code: string): string {
  return validationIssueMessages[code] ?? 'Dữ liệu không hợp lệ. Hãy kiểm tra trường được chỉ ra.';
}

export function getDashboardAlertCopy(code: string) {
  return dashboardAlertCopy[code];
}

export function getDashboardActionLabel(code: string, fallback: string): string {
  return dashboardActionLabels[code] ?? dashboardActionLabels[fallback] ?? 'Mở chi tiết';
}
